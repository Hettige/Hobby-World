// Public online store: no sign-in. Nothing here may expose cost, supplier or customer data.
import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { config } from '../config.ts';
import { productSelect, settings, staffIds, mailCustomer, canDeliver } from '../store.ts';
import { email, fail, id, notify, text } from '../util.ts';
import { billNo, money } from '../../shared/constants.ts';

export const shop = Router();

shop.get('/info', async (_req, res) => {
  const s = await settings();
  res.json({ ...s, deliveryFee: Number(s.deliveryFee) || 0, canDeliver: canDeliver(s) });
});

const publicProduct = (p: any) => ({
  id: p.id, name: p.name, category: p.category, model: p.model, description: p.description, condition: p.condition,
  price: p.price, warrantyMonths: p.warrantyMonths, image: !!p.image, available: Math.max(0, p.stock - p.reserved),
});
const ratings = async () => new Map((await db.all(`SELECT product_id AS id, AVG(rating) AS rating, COUNT(*) AS reviews FROM reviews
  WHERE status='published' GROUP BY product_id`)).map((r) => [r.id, { rating: Number(r.rating), reviews: r.reviews }]));

shop.get('/products', async (_req, res) => {
  const rows = await db.all(`${productSelect} WHERE p.active=1 AND p.published=1 ORDER BY p.created_at DESC, p.id DESC`);
  const stars = await ratings();
  res.json(rows.map((p) => ({ ...publicProduct(p), ...(stars.get(p.id) ?? { rating: 0, reviews: 0 }) })));
});

const onSale = async (productId: number) =>
  (await db.one(`${productSelect} WHERE p.id=? AND p.active=1 AND p.published=1`, [productId])) ?? fail(404, 'This item is no longer sold.');

shop.get('/products/:id', async (req, res) => {
  const p = await onSale(id(req.params.id));
  const extra = await db.one('SELECT details FROM products WHERE id=?', [p.id]);
  res.json({
    ...publicProduct(p), details: extra!.details,
    ...((await ratings()).get(p.id) ?? { rating: 0, reviews: 0 }),
    photos: await db.all('SELECT id, credit, source FROM product_images WHERE product_id=? ORDER BY position, id', [p.id]),
    comments: await db.all(`SELECT id, name, rating, comment, verified, created_at AS createdAt FROM reviews
      WHERE product_id=? AND status='published' ORDER BY id DESC LIMIT 100`, [p.id]),
  });
});

shop.get('/photo/:id', async (req, res) => {
  const row = await db.one('SELECT i.file FROM product_images i JOIN products p ON p.id=i.product_id WHERE i.id=? AND p.active=1', [id(req.params.id)]);
  if (!row) fail(404, 'No picture.');
  res.sendFile(path.join(config.uploadDir, path.basename(row.file)));
});

shop.get('/image/:id', async (req, res) => {
  const row = await db.one('SELECT image FROM products WHERE id=? AND active=1', [id(req.params.id)]);
  if (!row?.image) fail(404, 'No picture.');
  res.sendFile(path.join(config.uploadDir, path.basename(row.image)));
});

const recent = new Map<string, number[]>();
/** At most five submissions of a kind in ten minutes from one address. */
function limit(key: string) {
  const since = Date.now() - 10 * 60_000;
  const times = (recent.get(key) ?? []).filter((t) => t > since);
  if (times.length >= 5) fail(429, 'Too many just now. Please try again later.');
  recent.set(key, [...times, Date.now()]);
}

const phoneNumber = (value: unknown) => {
  const s = text(value, 'Phone number', 20).replace(/[\s-]/g, '');
  if (!/^\+?\d{9,15}$/.test(s)) fail(400, 'Enter a valid phone number.');
  return s;
};

shop.post('/orders', async (req, res) => {
  const name = text(req.body?.name, 'Your name', 100);
  const phone = phoneNumber(req.body.phone);
  const mail = email(req.body.email);
  const note = text(req.body.note, 'Note', 500, false);
  const wanted = new Map<number, number>();
  for (const item of Array.isArray(req.body.items) ? req.body.items.slice(0, 30) : []) {
    const qty = Number(item?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) fail(400, 'Order between 1 and 10 of each item.');
    wanted.set(id(item.id), qty);
  }
  if (!wanted.size) fail(400, 'Your basket is empty.');
  const delivery = req.body.fulfilment === 'delivery';
  const info = await settings();
  if (delivery && !canDeliver(info)) fail(400, 'Home delivery is not available yet.');
  const address = text(req.body.address, 'Delivery address', 300, delivery);
  const fee = delivery ? Math.max(0, Number(info.deliveryFee) || 0) : 0;
  limit(`order ${req.ip}`);
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const total = await transaction(async (tx) => {
    let sum = 0;
    const lines: [number, number, number][] = [];
    for (const [productId, qty] of [...wanted].sort((a, b) => a[0] - b[0])) {
      // Lock the product first so that two customers cannot reserve the last unit.
      await tx.one('SELECT id FROM products WHERE id=? FOR UPDATE', [productId]);
      const p = await tx.one(`${productSelect} WHERE p.id=? AND p.active=1 AND p.published=1`, [productId]);
      if (!p) fail(409, 'An item in your basket is no longer sold.');
      if (p.stock - p.reserved < qty) fail(409, `Only ${Math.max(0, p.stock - p.reserved)} of ${p.name} left.`);
      sum += Math.round(p.price * 100) * qty;
      lines.push([productId, qty, p.price]);
    }
    sum += Math.round(fee * 100);
    const order = await tx.run('INSERT INTO orders (code,name,phone,email,note,total,fulfilment,address,delivery_fee) VALUES (?,?,?,?,?,?,?,?,?)',
      [code, name, phone, mail, note, sum / 100, delivery ? 'delivery' : 'pickup', address, fee]);
    for (const line of lines) await tx.run('INSERT INTO order_items (order_id,product_id,qty,price) VALUES (?,?,?,?)', [order.insertId, ...line]);
    return sum / 100;
  });
  for (const userId of await staffIds())
    await notify(userId, `New online order ${code} from ${name}: ${money(total)}`, '/staff/orders', db, 'order');
  await mailCustomer(mail, `Your order ${code}`, delivery
    ? `Order ${code}: ${money(total)} including delivery. Transfer it to ${info.accountName}, ${info.bankName} ${info.bankBranch}, account ${info.accountNumber}, then send the slip with your order code on WhatsApp to +${info.whatsapp}.`
    : `We received order ${code} for ${money(total)}. We will tell you when it is ready. Pay at the shop.`);
  res.status(201).json({ code, total, fulfilment: delivery ? 'delivery' : 'pickup' });
});

/** Needs both the order code and the phone number used to place it. */
shop.get('/track', async (req, res) => {
  const code = text(req.query.code, 'Order code', 8).toUpperCase();
  const phone = phoneNumber(req.query.phone);
  const order = await db.one('SELECT id, code, status, total, fulfilment, delivery_fee AS deliveryFee, paid_at AS paidAt, created_at AS createdAt FROM orders WHERE code=? AND phone=?', [code, phone]);
  if (!order) fail(404, 'No order matches that code and phone number.');
  const items = await db.all('SELECT p.name, i.qty, i.price FROM order_items i JOIN products p ON p.id=i.product_id WHERE i.order_id=?', [order.id]);
  const sale = await db.one('SELECT id FROM sales WHERE order_id=? AND voided=0', [order.id]);
  res.json({ code: order.code, status: order.status, total: order.total, fulfilment: order.fulfilment, deliveryFee: order.deliveryFee, paid: !!order.paidAt, createdAt: order.createdAt, items, bill: sale ? billNo(sale.id) : null });
});

/** Reviews wait for the owner's approval. A phone number that bought the item marks them as verified. */
shop.post('/products/:id/reviews', async (req, res) => {
  const p = await onSale(id(req.params.id));
  const name = text(req.body?.name, 'Your name', 60);
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'Choose a rating from 1 to 5 stars.');
  const comment = text(req.body.comment, 'Your review', 800);
  const phone = text(req.body.phone, 'Phone number', 20, false).replace(/[\s-]/g, '');
  limit(`review ${req.ip}`);
  const bought = !!phone && !!(await db.one(`SELECT 1 AS x FROM sales s JOIN sale_items i ON i.sale_id=s.id
    WHERE s.voided=0 AND s.customer_phone=? AND i.product_id=? LIMIT 1`, [phone, p.id]));
  await db.run('INSERT INTO reviews (product_id,name,rating,comment,verified) VALUES (?,?,?,?,?)', [p.id, name, rating, comment, bought ? 1 : 0]);
  for (const userId of await staffIds(true)) await notify(userId, `New ${rating}-star review of ${p.name} is waiting`, '/staff/reviews', db, 'order');
  res.status(201).json({ ok: true });
});
