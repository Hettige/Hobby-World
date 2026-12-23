import { Router } from 'express';
import { db } from '../db.ts';
import { endOtherSessions, hashPassword, requireRole, toUser, userColumns } from '../auth.ts';
import { audit, day, email, fail, id, oneOf, text } from '../util.ts';
import { config } from '../config.ts';
import { processOutbox } from '../mail.ts';
import { DEFAULTS, productSelect, settings } from '../store.ts';
import { billNo, passwordProblem, ROLES } from '../../shared/constants.ts';

export const overview = Router();

export async function dayFigures(date: string) {
  const row = await db.one(`SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total,
    COALESCE(SUM(IF(method='cash',total,0)),0) AS cash, COALESCE(SUM(IF(method='card',total,0)),0) AS card,
    COALESCE(SUM(IF(method='transfer',total,0)),0) AS transfer FROM sales WHERE voided=0 AND DATE(created_at)=?`, [date]);
  return { day: date, ...row };
}

overview.get('/dashboard', async (req, res) => {
  const owner = req.user.role === 'owner';
  const today = await dayFigures(day());
  const month = await db.one(`SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total FROM sales WHERE voided=0 AND created_at>=?`, [`${day().slice(0, 7)}-01`]);
  const profit = owner ? (await db.one(`SELECT COALESCE(SUM((i.price-i.cost)*i.qty),0)
    - COALESCE((SELECT SUM(discount) FROM sales WHERE voided=0 AND created_at>=?),0) AS profit
    FROM sale_items i JOIN sales s ON s.id=i.sale_id WHERE s.voided=0 AND s.created_at>=?`, [`${day().slice(0, 7)}-01`, `${day().slice(0, 7)}-01`])).profit : null;
  const perDay = await db.all(`SELECT DATE(created_at) AS day, SUM(total) AS total, COUNT(*) AS bills FROM sales
    WHERE voided=0 AND created_at>=? GROUP BY DATE(created_at)`, [day(-13)]);
  const trend = Array.from({ length: 14 }, (_, i) => {
    const key = day(i - 13);
    const found = perDay.find((r) => r.day === key);
    return { day: key, total: Number(found?.total ?? 0), bills: Number(found?.bills ?? 0) };
  });
  const categories = await db.all(`SELECT c.name, SUM(i.qty*i.price) AS total, SUM(i.qty) AS units FROM sale_items i
    JOIN sales s ON s.id=i.sale_id JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id
    WHERE s.voided=0 AND s.created_at>=? GROUP BY c.id, c.name ORDER BY total DESC`, [day(-29)]);
  const best = await db.all(`SELECT i.name, SUM(i.qty) AS units, SUM(i.qty*i.price) AS total FROM sale_items i JOIN sales s ON s.id=i.sale_id
    WHERE s.voided=0 AND s.created_at>=? GROUP BY i.product_id, i.name ORDER BY units DESC, total DESC LIMIT 5`, [day(-29)]);
  const low = await db.all(`${productSelect} WHERE p.active=1 AND p.stock<=p.reorder_level ORDER BY p.stock, p.name LIMIT 8`);
  const recent = await db.all(`SELECT id, total, customer_name AS customerName, created_at AS createdAt, voided FROM sales ORDER BY id DESC LIMIT 6`);
  const stock = await db.one(`SELECT COALESCE(SUM(stock),0) AS units, COALESCE(SUM(stock*price),0) AS value, COALESCE(SUM(stock*cost),0) AS cost FROM products WHERE active=1`);
  const orders = await db.one(`SELECT COALESCE(SUM(status='new'),0) AS fresh, COALESCE(SUM(status='ready'),0) AS ready FROM orders`);
  res.json({
    today, month, profit, trend, categories, best, recent: recent.map((s) => ({ ...s, billNo: billNo(s.id) })),
    low: low.map((p) => ({ id: p.id, name: p.name, category: p.category, image: !!p.image, itemNo: p.itemNo, stock: p.stock })),
    stock: { units: Number(stock.units), value: stock.value, cost: owner ? stock.cost : null },
    orders: { fresh: Number(orders.fresh), ready: Number(orders.ready) },
    closed: !!(await db.one('SELECT id FROM day_closes WHERE day=?', [day()])),
  });
});

overview.get('/days', async (_req, res) => {
  res.json({
    today: await dayFigures(day()),
    history: await db.all(`SELECT d.id, d.day, d.bills, d.total, d.cash, d.counted, d.note, u.name, d.created_at AS createdAt
      FROM day_closes d JOIN users u ON u.id=d.user_id ORDER BY d.day DESC LIMIT 400`),
  });
});

/** Saves the day's takings once, with the cash actually counted. */
overview.post('/days', async (req, res) => {
  const counted = Number(req.body?.counted);
  if (req.body?.counted === '' || !Number.isFinite(counted) || counted < 0) fail(400, 'Enter the cash counted in the drawer.');
  const note = text(req.body.note, 'Note', 300, false);
  const f = await dayFigures(day());
  if (await db.one('SELECT id FROM day_closes WHERE day=?', [f.day])) fail(409, 'Today is already closed.');
  await db.run('INSERT INTO day_closes (day,bills,total,cash,counted,note,user_id) VALUES (?,?,?,?,?,?,?)',
    [f.day, f.bills, f.total, f.cash, counted, note, req.user.id]);
  await audit(req.user.id, 'day-close', `${f.day} total ${f.total}, counted ${counted}`);
  res.status(201).json({ ok: true });
});

overview.get('/notifications', async (req, res) => {
  const items = await db.all(`SELECT id, text, link, kind, read_at AS readAt, created_at AS createdAt
    FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100`, [req.user.id]);
  const unread = await db.one('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL', [req.user.id]);
  const orders = await db.one(`SELECT COUNT(*) AS n FROM orders WHERE status='new'`);
  res.json({ items, unread: unread.n, orders: orders.n });
});
overview.post('/notifications/read', async (req, res) => {
  const one = req.body.id ? id(req.body.id) : 0;
  await db.run('UPDATE notifications SET read_at=NOW() WHERE user_id=? AND read_at IS NULL AND (?=0 OR id=?)', [req.user.id, one, one]);
  res.json({ ok: true });
});
overview.delete('/notifications/read', async (req, res) => {
  await db.run('DELETE FROM notifications WHERE user_id=? AND read_at IS NOT NULL', [req.user.id]);
  res.json({ ok: true });
});

// Everything below is for the owner.
const owner = requireRole('owner');

overview.get('/reviews', owner, async (_req, res) => {
  res.json(await db.all(`SELECT r.id, r.name, r.rating, r.comment, r.verified, r.status, r.created_at AS createdAt, p.name AS product
    FROM reviews r JOIN products p ON p.id=r.product_id ORDER BY r.status<>'pending', r.id DESC LIMIT 500`));
});
overview.put('/reviews/:id', owner, async (req, res) => {
  const status = oneOf(req.body?.status, ['published', 'hidden'], 'status');
  const done = await db.run('UPDATE reviews SET status=? WHERE id=?', [status, id(req.params.id)]);
  if (!done.affectedRows) fail(404, 'Review not found.');
  await audit(req.user.id, `review-${status}`, `Review ${req.params.id}`);
  res.json({ ok: true });
});

overview.get('/users', owner, async (_req, res) => {
  res.json((await db.all(`SELECT ${userColumns} FROM users u ORDER BY u.name`)).map(toUser));
});
overview.post('/users', owner, async (req, res) => {
  const username = text(req.body?.username, 'Username', 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,}$/.test(username)) fail(400, 'Use at least 3 letters or numbers for the username.');
  if (await db.one('SELECT id FROM users WHERE username=?', [username])) fail(409, 'That username is taken.');
  const password = String(req.body.password ?? '');
  const problem = passwordProblem(password);
  if (problem) fail(400, problem);
  await db.run('INSERT INTO users (username,password_hash,name,email,role,must_change) VALUES (?,?,?,?,?,1)',
    [username, await hashPassword(password), text(req.body.name, 'Name', 100), email(req.body.email), oneOf(req.body.role, Object.keys(ROLES), 'role')]);
  await audit(req.user.id, 'user-create', username);
  res.status(201).json({ ok: true });
});
overview.put('/users/:id', owner, async (req, res) => {
  const userId = id(req.params.id);
  const user = await db.one('SELECT username FROM users WHERE id=?', [userId]);
  if (!user) fail(404, 'User not found.');
  const role = oneOf(req.body?.role, Object.keys(ROLES), 'role');
  const active = req.body.active ? 1 : 0;
  if (userId === req.user.id && (role !== 'owner' || !active)) fail(400, 'You cannot remove your own owner access.');
  await db.run('UPDATE users SET name=?, email=?, role=?, active=? WHERE id=?',
    [text(req.body.name, 'Name', 100), email(req.body.email), role, active, userId]);
  if (req.body.password) {
    const problem = passwordProblem(String(req.body.password));
    if (problem) fail(400, problem);
    await db.run('UPDATE users SET password_hash=?, must_change=? WHERE id=?',
      [await hashPassword(String(req.body.password)), userId === req.user.id ? 0 : 1, userId]);
  }
  if (!active || req.body.password) await endOtherSessions(userId, req);
  await audit(req.user.id, 'user-update', user.username);
  res.json({ ok: true });
});

overview.put('/settings', owner, async (req, res) => {
  const limits: Record<string, number> = { shopName: 60, address: 200, phone: 40, email: 120, billFooter: 300, openingHours: 120,
    bankName: 80, accountName: 80, accountNumber: 40, bankBranch: 60, whatsapp: 15, deliveryFee: 8, deliveryNote: 300, warrantyTerms: 500 };
  for (const key of Object.keys(DEFAULTS)) {
    const value = key === 'email' ? email(req.body?.email) : text(req.body?.[key], key, limits[key], key === 'shopName');
    if (key === 'whatsapp' && value && !/^\d{9,15}$/.test(value)) fail(400, 'Enter the WhatsApp number with country code, digits only.');
    if (key === 'deliveryFee' && value && !/^\d+(\.\d\d?)?$/.test(value)) fail(400, 'Enter a valid delivery fee.');
    await db.run('REPLACE INTO settings (name,value) VALUES (?,?)', [key, value]);
  }
  await audit(req.user.id, 'settings', 'Shop details changed');
  res.json(await settings());
});

overview.get('/mail', owner, async (_req, res) => {
  res.json({
    configured: !!config.smtp.host,
    outbox: await db.all(`SELECT id, to_email AS toEmail, subject, status, error, created_at AS createdAt FROM email_outbox ORDER BY id DESC LIMIT 100`),
  });
});
overview.post('/mail/test', owner, async (req, res) => {
  if (!config.smtp.host) fail(400, 'Email is not configured. Fill in the SMTP settings in .env and restart.');
  if (!req.user.email) fail(400, 'Add your email address under Account first.');
  await db.run('INSERT INTO email_outbox (user_id,to_email,subject,body,link) VALUES (?,?,?,?,?)',
    [req.user.id, req.user.email, 'Hobby World test email', 'Email delivery is working.', '/staff']);
  await processOutbox();
  res.json(await db.one('SELECT status, error FROM email_outbox WHERE user_id=? ORDER BY id DESC LIMIT 1', [req.user.id]));
});

overview.get('/audit', owner, async (_req, res) => {
  res.json(await db.all(`SELECT a.id, a.action, a.detail, a.created_at AS createdAt, u.name FROM audit_log a
    LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 1000`));
});
