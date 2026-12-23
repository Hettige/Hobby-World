import { db } from './db.ts';
import { hashPassword } from './auth.ts';
import { config } from './config.ts';
import { DEFAULTS } from './store.ts';
import { day } from './util.ts';
import { applyCatalogue, CATEGORIES } from './demo.ts';

/** Local demonstration password. Set DEMO_DATA=0 before real use. */
export const DEMO_PASSWORD = 'Demo@1234';

export async function seed() {
  const fresh = !(await db.one('SELECT COUNT(*) AS n FROM users')).n;
  const hash = fresh ? await hashPassword(DEMO_PASSWORD) : '';
  const add = (username: string, name: string, role: string) =>
    db.run('INSERT INTO users (username,password_hash,name,role,must_change) VALUES (?,?,?,?,?)', [username, hash, name, role, config.demoData ? 0 : 1]);
  const owner = fresh ? (await add('owner', 'Shop Owner', 'owner')).insertId : 0;
  for (const [name, value] of Object.entries(DEFAULTS)) await db.run('INSERT IGNORE INTO settings VALUES (?,?)', [name, value]);
  if (fresh) for (const name of CATEGORIES) await db.run('INSERT INTO categories (name) VALUES (?)', [name]);
  if (!config.demoData) return;
  await applyCatalogue();
  if (!fresh) return;
  const cashier = (await add('cashier', 'Demo Cashier', 'cashier')).insertId;

  // Two weeks of sample bills so that the charts and reports have something to show.
  const all = await db.all('SELECT id, item_no, name, price, cost, warranty_months FROM products ORDER BY id');
  const pick = [11, 2, 9, 13, 1, 14, 4, 12, 3, 5, 10, 6];
  for (let back = 13, n = 0; back >= 0; back--) {
    for (let b = 0; b < 1 + (back % 3); b++, n++) {
      const p = all[pick[n % pick.length]];
      const qty = p.price < 3000 ? 1 + (n % 3) : 1;
      const at = `${day(-back)} ${String(9 + b * 3).padStart(2, '0')}:15:00`;
      const total = p.price * qty;
      const sale = await db.run(`INSERT INTO sales (customer_name,customer_phone,user_id,subtotal,total,paid,method,created_at) VALUES (?,?,?,?,?,?,?,?)`,
        [n % 2 ? 'Walk-in customer' : 'Sample customer', n % 2 ? '' : '0700000000', n % 4 ? cashier : owner, total, total, total, n % 3 ? 'cash' : 'card', at]);
      await db.run('INSERT INTO sale_items (sale_id,product_id,name,item_no,qty,price,cost,warranty_months) VALUES (?,?,?,?,?,?,?,?)',
        [sale.insertId, p.id, p.name, p.item_no, qty, p.price, p.cost, p.warranty_months]);
    }
  }
  const drone = await db.one(`SELECT id, price FROM products WHERE item_no='DR-2001'`);
  const order = await db.run(`INSERT INTO orders (code,name,phone,note,total) VALUES ('DEMO0001','Sample customer','0700000000','Collecting on Saturday',?)`, [drone!.price]);
  await db.run('INSERT INTO order_items VALUES (?,?,?,?)', [order.insertId, drone!.id, 1, drone!.price]);
}
