import { Router } from 'express';
import { db, transaction } from '../db.ts';
import { requireRole } from '../auth.ts';
import { removeImage, saveImage, upload } from '../upload.ts';
import { checkStock, productSelect } from '../store.ts';
import { audit, fail, id, oneOf, text } from '../util.ts';
import { CONDITIONS, WARRANTIES } from '../../shared/constants.ts';

export const products = Router();
export const amount = (value: unknown, label: string) => {
  const n = Number(value);
  if (value === '' || value === null || !Number.isFinite(n) || n < 0 || n > 100_000_000) fail(400, `Enter a valid ${label}.`);
  return Math.round(n * 100) / 100;
};
export const whole = (value: unknown, label: string, min = 0, max = 100_000) => {
  const n = Number(value);
  if (value === '' || !Number.isInteger(n) || n < min || n > max) fail(400, `Enter a valid ${label}.`);
  return n;
};

products.get('/', async (req, res) => {
  const rows = await db.all(`${productSelect} WHERE p.active=1 ORDER BY p.name`);
  // Purchase cost and supplier details are for the owner only.
  const details = new Map((await db.all('SELECT id, details FROM products WHERE active=1')).map((r) => [r.id, r.details]));
  for (const r of rows) r.details = details.get(r.id);
  res.json(req.user.role === 'owner' ? rows : rows.map(({ cost, supplierName, supplierPhone, supplierNic, ...p }) => p));
});

products.get('/categories', async (_req, res) => { res.json(await db.all(`SELECT id, name FROM categories c WHERE EXISTS(SELECT 1 FROM products p WHERE p.category_id=c.id AND p.active=1)
  OR NOT EXISTS(SELECT 1 FROM products p WHERE p.category_id=c.id) ORDER BY name`)); });

products.post('/categories', requireRole('owner'), async (req, res) => {
  const name = text(req.body?.name, 'Category name', 60);
  if (await db.one('SELECT id FROM categories WHERE name=?', [name])) fail(409, 'That category already exists.');
  await db.run('INSERT INTO categories (name) VALUES (?)', [name]);
  res.status(201).json({ ok: true });
});

async function values(body: any, productId = 0) {
  const itemNo = text(body.itemNo, 'Item number', 40);
  if (await db.one('SELECT id FROM products WHERE item_no=? AND id<>?', [itemNo, productId])) fail(409, 'That item number is already in use.');
  const categoryId = id(body.categoryId);
  if (!(await db.one('SELECT id FROM categories WHERE id=?', [categoryId]))) fail(400, 'Choose a category.');
  return {
    item_no: itemNo, name: text(body.name, 'Name', 120), category_id: categoryId, model: text(body.model, 'Model', 80, false),
    description: text(body.description, 'Description', 1000, false),
    details: text(body.details, 'Details', 1500, false),
    item_condition: oneOf(body.condition || 'new', Object.keys(CONDITIONS), 'condition'),
    price: amount(body.price, 'selling price'), cost: amount(body.cost || 0, 'cost'),
    reorder_level: whole(body.reorderLevel || 0, 'reorder level'),
    warranty_months: Number(oneOf(String(body.warrantyMonths || 0), Object.keys(WARRANTIES), 'warranty')),
    supplier_name: text(body.supplierName, 'Supplier name', 100, false), supplier_phone: text(body.supplierPhone, 'Supplier phone', 20, false),
    supplier_nic: text(body.supplierNic, 'Supplier NIC', 20, false), published: body.published ? 1 : 0,
  };
}

products.post('/', requireRole('owner'), async (req, res) => {
  const v = await values(req.body);
  const stock = whole(req.body.stock || 0, 'quantity');
  const productId = await transaction(async (tx) => {
    const { insertId } = await tx.run('INSERT INTO products SET ?', [{ ...v, stock }]);
    if (stock) await tx.run('INSERT INTO stock_moves (product_id,qty,reason,user_id) VALUES (?,?,?,?)', [insertId, stock, 'Opening stock', req.user.id]);
    await audit(req.user.id, 'product-create', `${v.item_no} ${v.name}`, tx);
    return insertId;
  });
  res.status(201).json({ id: productId });
});

const existing = async (productId: number) =>
  (await db.one('SELECT * FROM products WHERE id=? AND active=1', [productId])) ?? fail(404, 'Product not found.');

products.put('/:id', requireRole('owner'), async (req, res) => {
  const product = await existing(id(req.params.id));
  const v = await values(req.body, product.id);
  await db.run('UPDATE products SET ? WHERE id=?', [v, product.id]);
  await audit(req.user.id, 'product-update', `${v.item_no} ${v.name}${v.price !== product.price ? ` price ${product.price} -> ${v.price}` : ''}`);
  res.json({ ok: true });
});

/** Receiving (+) or writing off (-) stock, always with a reason. */
products.post('/:id/stock', requireRole('owner'), async (req, res) => {
  const product = await existing(id(req.params.id));
  const qty = whole(req.body?.qty, 'quantity', -100_000);
  const reason = text(req.body.reason, 'Reason', 200);
  if (!qty) fail(400, 'Enter how many to add or remove.');
  await transaction(async (tx) => {
    const done = await tx.run('UPDATE products SET stock=stock+? WHERE id=? AND stock+?>=0', [qty, product.id, qty]);
    if (!done.affectedRows) fail(409, 'Stock cannot go below zero.');
    await tx.run('INSERT INTO stock_moves (product_id,qty,reason,user_id) VALUES (?,?,?,?)', [product.id, qty, reason, req.user.id]);
    await audit(req.user.id, 'stock-adjust', `${product.item_no} ${qty > 0 ? '+' : ''}${qty}: ${reason}`, tx);
  });
  if (qty < 0) await checkStock([product.id]);
  res.json({ ok: true });
});

products.get('/:id/moves', requireRole('owner'), async (req, res) => {
  res.json(await db.all(`SELECT m.id, m.qty, m.reason, m.created_at AS createdAt, u.name FROM stock_moves m
    JOIN users u ON u.id=m.user_id WHERE m.product_id=? ORDER BY m.id DESC LIMIT 100`, [id(req.params.id)]));
});

/** The first photo by position is the cover, shown in lists. */
const setCover = (productId: number) => db.run(`UPDATE products SET image=COALESCE((SELECT file FROM product_images
  WHERE product_id=? ORDER BY position, id LIMIT 1),'') WHERE id=?`, [productId, productId]);

products.get('/:id/images', async (req, res) => {
  res.json(await db.all('SELECT id, credit FROM product_images WHERE product_id=? ORDER BY position, id', [id(req.params.id)]));
});

products.post('/:id/images', requireRole('owner'), upload.single('file'), async (req, res) => {
  const product = await existing(id(req.params.id));
  if (!req.file) fail(400, 'Choose a picture.');
  const count = await db.one('SELECT COUNT(*) AS n, COALESCE(MAX(position),-1) AS last FROM product_images WHERE product_id=?', [product.id]);
  if (count!.n >= 8) fail(400, 'An item can have up to 8 pictures.');
  const name = await saveImage(req.file);
  await db.run('INSERT INTO product_images (product_id,file,position) VALUES (?,?,?)', [product.id, name, count!.last + 1]);
  await setCover(product.id);
  res.json({ ok: true });
});

products.post('/:id/images/:photo/cover', requireRole('owner'), async (req, res) => {
  const product = await existing(id(req.params.id));
  await db.run(`UPDATE product_images SET position=(SELECT * FROM (SELECT MIN(position)-1 FROM product_images WHERE product_id=?) m)
    WHERE id=? AND product_id=?`, [product.id, id(req.params.photo), product.id]);
  await setCover(product.id);
  res.json({ ok: true });
});

products.delete('/:id/images/:photo', requireRole('owner'), async (req, res) => {
  const product = await existing(id(req.params.id));
  const row = await db.one('SELECT id, file FROM product_images WHERE id=? AND product_id=?', [id(req.params.photo), product.id]);
  if (!row) fail(404, 'Picture not found.');
  await db.run('DELETE FROM product_images WHERE id=?', [row.id]);
  await setCover(product.id);
  removeImage(row.file);
  res.json({ ok: true });
});

/** Removes a product from sale but keeps it on past bills. */
products.delete('/:id', requireRole('owner'), async (req, res) => {
  const product = await existing(id(req.params.id));
  if (await db.one(`SELECT 1 AS x FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_id=? AND o.status IN ('new','ready')`, [product.id]))
    fail(409, 'An open online order includes this item. Finish or cancel it first.');
  // The item number is freed so that it can be used again.
  await db.run(`UPDATE products SET active=0, item_no=CONCAT(LEFT(item_no,28),'~',id) WHERE id=?`, [product.id]);
  await audit(req.user.id, 'product-remove', `${product.item_no} ${product.name}`);
  res.json({ ok: true });
});
