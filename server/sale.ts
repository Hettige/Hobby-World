import { db } from './db.ts';
import type { Db } from './db.ts';
import { fail } from './util.ts';
import { billNo } from '../shared/constants.ts';

export const saleSelect = `SELECT s.id, s.customer_name AS customerName, s.customer_phone AS customerPhone, s.customer_email AS customerEmail,
  s.subtotal, s.discount, s.delivery_fee AS deliveryFee, s.total, s.paid, s.method, s.voided, s.void_reason AS voidReason,
  s.created_at AS createdAt, u.name AS cashier,
  (SELECT SUM(qty) FROM sale_items WHERE sale_id=s.id) AS units FROM sales s JOIN users u ON u.id=s.user_id`;

export async function loadSale(saleId: number, conn: Db = db) {
  const sale = await conn.one(`${saleSelect} WHERE s.id=?`, [saleId]);
  if (!sale) fail(404, 'Bill not found.');
  sale.billNo = billNo(sale.id);
  sale.items = await conn.all(`SELECT i.id, i.name, i.item_no AS itemNo, i.serial, i.qty, i.price, i.warranty_months AS warrantyMonths,
    DATE_ADD(DATE(s.created_at), INTERVAL i.warranty_months MONTH) AS expires
    FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE i.sale_id=? ORDER BY i.id`, [saleId]);
  return sale;
}
