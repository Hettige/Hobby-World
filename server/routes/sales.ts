import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { loadSale, saleSelect } from '../sale.ts';
import { saleInvoice } from '../invoice.ts';
import { requireRole } from '../auth.ts';
import { checkStock, mailCustomer, RESERVED } from '../store.ts';
import { audit, day, email, fail, id, oneOf, text } from '../util.ts';
import { amount, whole } from './products.ts';
import { billNo, money, PAYMENTS, WARRANTIES } from '../../shared/constants.ts';

export const sales = Router();

sales.get('/', async (_req, res) => {
  const rows = await db.all(`${saleSelect} ORDER BY s.id DESC LIMIT 2000`);
  res.json(rows.map((s) => ({ ...s, billNo: billNo(s.id) })));
});

sales.post('/', async (req, res) => {
  const body = req.body;
  const lines: any[] = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
  if (!lines.length) fail(400, 'Add at least one item to the bill.');
  const method = oneOf(body.method || 'cash', Object.keys(PAYMENTS), 'payment method');
  const customerName = text(body.customerName, 'Customer name', 100, false);
  const customerPhone = text(body.customerPhone, 'Mobile number', 20, false).replace(/[\s-]/g, '');
  const discount = amount(body.discount || 0, 'discount');
  const orderId = body.orderId ? id(body.orderId) : null;
  const typedEmail = email(body.customerEmail);

  const result = await transaction(async (tx) => {
    let order: any;
    if (orderId) {
      order = await tx.one('SELECT * FROM orders WHERE id=? FOR UPDATE', [orderId]);
      if (!order || !['new', 'ready'].includes(order.status)) fail(409, 'That order is already closed.');
      if (order.fulfilment === 'delivery' && !order.paid_at) fail(409, 'Confirm the bank transfer before completing this delivery.');
      // Closing it first releases its own reservation for the stock check below.
      await tx.run(`UPDATE orders SET status='collected' WHERE id=?`, [orderId]);
    }
    const reservedPrices = new Map(order ? (await tx.all('SELECT product_id, price FROM order_items WHERE order_id=?', [orderId]))
      .map((r) => [r.product_id, r.price]) : []);
    const items: any[] = [];
    let subtotal = 0;
    for (const line of [...lines].sort((a, b) => Number(a.productId) - Number(b.productId))) {
      const productId = id(line.productId);
      const qty = whole(line.qty, 'quantity', 1, 1000);
      await tx.one('SELECT id FROM products WHERE id=? FOR UPDATE', [productId]);
      const p = await tx.one(`SELECT p.*, ${RESERVED} AS reserved FROM products p WHERE p.id=? AND p.active=1`, [productId]);
      if (!p) fail(409, 'An item on this bill is no longer sold.');
      if (p.stock - p.reserved < qty)
        fail(409, `Only ${Math.max(0, p.stock - p.reserved)} of ${p.name} can be sold${p.reserved ? ' (others are reserved online)' : ''}.`);
      // Only the owner may change a price; a reserved order keeps the price the customer saw.
      const price = reservedPrices.get(productId) ??
        (req.user.role === 'owner' && line.price !== undefined && line.price !== '' ? amount(line.price, 'price') : p.price);
      const warranty = Number(oneOf(String(line.warrantyMonths ?? p.warranty_months), Object.keys(WARRANTIES), 'warranty'));
      items.push([productId, p.name, p.item_no, text(line.serial, 'Serial number', 60, false), qty, price, p.cost, warranty]);
      subtotal += Math.round(price * 100) * qty;
      await tx.run('UPDATE products SET stock=stock-? WHERE id=?', [qty, productId]);
    }
    if (Math.round(discount * 100) > subtotal) fail(400, 'The discount is more than the bill.');
    const fee = Number(order?.delivery_fee ?? 0);
    const total = (subtotal - Math.round(discount * 100) + Math.round(fee * 100)) / 100;
    const mail = typedEmail || order?.email || '';
    const paid = method === 'cash' && body.paid !== undefined && body.paid !== '' ? amount(body.paid, 'amount paid') : total;
    if (paid < total) fail(400, `The amount paid is less than ${money(total)}.`);
    const { insertId } = await tx.run(`INSERT INTO sales (customer_name,customer_phone,customer_email,user_id,order_id,subtotal,discount,delivery_fee,total,paid,method)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [customerName || order?.name || '', customerPhone || order?.phone || '', mail, req.user.id, orderId,
      subtotal / 100, discount, fee, total, paid, method]);
    for (const item of items) {
      await tx.run('INSERT INTO sale_items (sale_id,product_id,name,item_no,serial,qty,price,cost,warranty_months) VALUES (?,?,?,?,?,?,?,?,?)', [insertId, ...item]);
      await tx.run('INSERT INTO stock_moves (product_id,qty,reason,user_id) VALUES (?,?,?,?)', [item[0], -item[4], `Sold on ${billNo(insertId)}`, req.user.id]);
    }
    await audit(req.user.id, 'sale', `${billNo(insertId)} ${money(total)}`, tx);
    return { id: insertId, mail, total, productIds: items.map((i) => i[0]) };
  });
  await checkStock(result.productIds);
  await sendReceipt(result.id, result.mail, result.total);
  res.status(201).json(await loadSale(result.id));
});

sales.get('/:id', async (req, res) => { res.json(await loadSale(id(req.params.id))); });

/** Cancels a bill and puts the items back on the shelf. */
sales.post('/:id/void', requireRole('owner'), async (req, res) => {
  const saleId = id(req.params.id);
  const reason = text(req.body?.reason, 'A reason', 200);
  await transaction(async (tx) => {
    const sale = await tx.one('SELECT voided, DATE(created_at) AS day, order_id AS orderId FROM sales WHERE id=? FOR UPDATE', [saleId]);
    if (!sale) fail(404, 'Bill not found.');
    if (sale.voided) fail(409, 'This bill is already cancelled.');
    if (await tx.one('SELECT id FROM day_closes WHERE day=?', [sale.day])) fail(409, 'That day is already closed.');
    await tx.run('UPDATE sales SET voided=1, void_reason=? WHERE id=?', [reason, saleId]);
    for (const item of await tx.all('SELECT product_id AS productId, qty FROM sale_items WHERE sale_id=?', [saleId])) {
      await tx.run('UPDATE products SET stock=stock+? WHERE id=?', [item.qty, item.productId]);
      await tx.run('INSERT INTO stock_moves (product_id,qty,reason,user_id) VALUES (?,?,?,?)', [item.productId, item.qty, `Cancelled ${billNo(saleId)}`, req.user.id]);
    }
    if (sale.orderId) await tx.run(`UPDATE orders SET status='cancelled' WHERE id=?`, [sale.orderId]);
    await audit(req.user.id, 'sale-void', `${billNo(saleId)}: ${reason}`, tx);
  });
  res.json({ ok: true });
});

sales.get('/:id/pdf', async (req, res) => {
  const file = await saleInvoice(id(req.params.id));
  res.attachment(file.filename).send(file.content);
});

const sendReceipt = (saleId: number, to: string, total: number) => mailCustomer(to, `Your receipt ${billNo(saleId)}`,
  `Thank you for your purchase. Bill ${billNo(saleId)} for ${money(total)} is attached with its warranty slip.`, saleId);

/** Emails the bill again, or for the first time to an address given now. */
sales.post('/:id/email', async (req, res) => {
  const sale = await loadSale(id(req.params.id));
  const to = email(req.body?.email) || sale.customerEmail;
  if (!to) fail(400, 'Enter the customer email address.');
  if (!(await sendReceipt(sale.id, to, sale.total))) fail(400, 'Email is not set up on this computer. Print or download the bill instead.');
  await db.run('UPDATE sales SET customer_email=? WHERE id=?', [to, sale.id]);
  res.json({ ok: true });
});

/** Finds past sales by bill number, mobile number or serial, with warranty expiry. */
export const warranty = Router();
warranty.get('/', async (req, res) => {
  const q = text(req.query.q, 'Bill, mobile or serial number', 60).replace(/[\s-]/g, '');
  const bill = /^(?:HW)?0*(\d{1,9})$/i.exec(q);
  const rows = await db.all(`SELECT i.id, s.id AS saleId, i.name, i.item_no AS itemNo, i.serial, i.qty, i.warranty_months AS months,
    s.created_at AS soldAt, s.customer_name AS customerName, s.customer_phone AS customerPhone,
    DATE_ADD(DATE(s.created_at), INTERVAL i.warranty_months MONTH) AS expires
    FROM sale_items i JOIN sales s ON s.id=i.sale_id
    WHERE s.voided=0 AND (s.id=? OR s.customer_phone=? OR i.serial=? OR i.item_no=?) ORDER BY s.id DESC LIMIT 100`,
    [bill ? Number(bill[1]) : 0, q, q, q]);
  res.json(rows.map((r) => ({ ...r, billNo: billNo(r.saleId), covered: r.months > 0 && r.expires >= day() })));
});

export const orders = Router();
orders.get('/', async (_req, res) => {
  const rows = await db.all(`SELECT id, code, name, phone, email, note, status, total, fulfilment, address, delivery_fee AS deliveryFee, paid_at AS paidAt,
    created_at AS createdAt FROM orders ORDER BY id DESC LIMIT 500`);
  const items = rows.length ? await db.all(`SELECT i.order_id AS orderId, i.product_id AS productId, p.name, i.qty, i.price, p.warranty_months AS warrantyMonths
    FROM order_items i JOIN products p ON p.id=i.product_id WHERE i.order_id IN (?)`, [rows.map((r) => r.id)]) : [];
  res.json(rows.map((r) => ({ ...r, items: items.filter((i) => i.orderId === r.id) })));
});
/** The staff have seen the bank slip and the money. */
orders.post('/:id/paid', async (req, res) => {
  const order = await db.one('SELECT * FROM orders WHERE id=?', [id(req.params.id)]);
  if (!order || order.fulfilment !== 'delivery' || order.paid_at || !['new', 'ready'].includes(order.status)) fail(409, 'That order cannot be marked as paid.');
  await db.run('UPDATE orders SET paid_at=NOW() WHERE id=?', [order.id]);
  await mailCustomer(order.email, `Payment received for order ${order.code}`, `We received your transfer of ${money(order.total)}. We will send your parcel soon.`);
  await audit(req.user.id, 'order-paid', `${order.code} ${money(order.total)}`);
  res.json({ ok: true });
});
orders.post('/:id/status', async (req, res) => {
  const status = oneOf(req.body?.status, ['ready', 'cancelled'], 'status');
  const orderId = id(req.params.id);
  const order = await db.one('SELECT * FROM orders WHERE id=?', [orderId]);
  if (status === 'ready' && order?.fulfilment === 'delivery' && !order.paid_at) fail(409, 'Confirm the bank transfer first.');
  const done = await db.run(`UPDATE orders SET status=? WHERE id=? AND status IN (${status === 'ready' ? "'new'" : "'new','ready'"})`, [status, orderId]);
  if (!order || !done.affectedRows) fail(409, 'That order cannot be changed.');
  await mailCustomer(order.email, `Order ${order.code}`, status === 'ready' ? (order.fulfilment === 'delivery' ? `Your order ${order.code} has been sent.` : `Your order ${order.code} is ready to collect.`) : `Your order ${order.code} was cancelled.`);
  await audit(req.user.id, `order-${status}`, order.code);
  res.json({ ok: true });
});
