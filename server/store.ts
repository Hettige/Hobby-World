import { db } from './db.ts';
import type { Db } from './db.ts';
import { config } from './config.ts';
import { day, notify } from './util.ts';

export const DEFAULTS = {
  shopName: 'R/C Hobby World', address: 'Mawanella, Sri Lanka', phone: '070 000 0000', email: '',
  billFooter: 'Please bring this bill for any warranty claim. Cash is not refunded. Thank you, come again!',
  openingHours: 'Monday to Saturday, 9.00 a.m. to 7.00 p.m.', bankName: '', accountName: '', accountNumber: '', bankBranch: '', whatsapp: '',
  deliveryFee: '0', deliveryNote: 'Delivered island-wide by courier in 2 to 4 working days after we confirm your payment.',
  warrantyTerms: 'Covers manufacturing faults only. Crash, water and wiring damage, and worn parts, are not covered. Bring the item with this slip.',
};
export type Settings = typeof DEFAULTS;

export async function settings(): Promise<Settings> {
  const rows = await db.all<{ name: string; value: string }>('SELECT name, value FROM settings');
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.name, r.value])) };
}

/** Units held by online orders that have not been collected or cancelled. */
export const RESERVED = `COALESCE((SELECT SUM(i.qty) FROM order_items i JOIN orders o ON o.id=i.order_id
  WHERE i.product_id=p.id AND o.status IN ('new','ready')),0)`;

export const productSelect = `SELECT p.id, p.item_no AS itemNo, p.name, p.category_id AS categoryId, c.name AS category, p.model,
  p.description, p.item_condition AS \`condition\`, p.price, p.cost, p.stock, p.reorder_level AS reorderLevel,
  p.warranty_months AS warrantyMonths, p.supplier_name AS supplierName, p.supplier_phone AS supplierPhone,
  p.supplier_nic AS supplierNic, p.image, p.published, p.active, p.created_at AS createdAt, ${RESERVED} AS reserved
  FROM products p JOIN categories c ON c.id=p.category_id`;

export async function staffIds(owners = false) {
  return (await db.all(`SELECT id FROM users WHERE active=1${owners ? " AND role='owner'" : ''}`)).map((u) => u.id as number);
}

/** Warns the owners once a day about each product at or below its reorder level. */
export async function checkStock(productIds: number[], conn: Db = db) {
  if (!productIds.length) return;
  const low = await conn.all('SELECT id, name, stock FROM products WHERE id IN (?) AND active=1 AND stock<=reorder_level', [productIds]);
  if (!low.length) return;
  for (const userId of await staffIds(true))
    for (const p of low)
      await notify(userId, p.stock ? `Low stock: ${p.name} (${p.stock} left)` : `Out of stock: ${p.name}`,
        '/staff/products', conn, 'stock', `low-${p.id}-${day()}`);
}

/** Emails a customer, when email is configured and they gave an address. A bill's PDF is attached when saleId is given. */
export async function mailCustomer(to: string, subject: string, body: string, saleId: number | null = null) {
  if (!to || !config.smtp.host) return false;
  await db.run('INSERT INTO email_outbox (to_email,subject,body,link,sale_id) VALUES (?,?,?,?,?)', [to, subject.slice(0, 200), body.slice(0, 1000), '/track', saleId]);
  return true;
}

/** Home delivery is offered once the owner has entered somewhere to pay and a number for the slip. */
export const canDeliver = (s: Settings) => !!(s.accountNumber && s.whatsapp);
