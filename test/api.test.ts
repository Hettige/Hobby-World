// Needs a running MySQL server. Uses its own database, which is dropped afterwards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import sharp from 'sharp';
import path from 'node:path';
import type { AddressInfo, Server } from 'node:net';

process.env.DB_NAME = 'hobby_world_test';
process.env.DEMO_DATA = '1';
process.env.SMTP_HOST = 'smtp.invalid';
process.env.MAIL_FROM = 'shop@example.test';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-test-'));

const database = await import('../server/db.ts');
const { initDb, closeDb } = database;
const { seed, DEMO_PASSWORD } = await import('../server/seed.ts');
const { createApp } = await import('../server/app.ts');
const { processOutbox, setSender } = await import('../server/mail.ts');

let server: Server;
let base = '';

before(async () => {
  await initDb();
  await database.db.run('DROP DATABASE hobby_world_test');
  await closeDb();
  await initDb();
  await seed();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => {
  server.close();
  await database.db.run('DROP DATABASE hobby_world_test');
  await closeDb();
  fs.rmSync(process.env.UPLOAD_DIR!, { recursive: true, force: true });
});

async function client(username?: string) {
  let cookie = '';
  const call = async (url: string, method = 'GET', body?: object | FormData) => {
    const form = body instanceof FormData;
    const res = await fetch(base + url, {
      method,
      headers: { 'x-requested-with': 'hw-app', cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) },
      body: form ? body : body && JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    const type = res.headers.get('content-type') ?? '';
    const data: any = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()).toString('utf8');
    return { status: res.status, data };
  };
  if (username) assert.equal((await call('/auth/login', 'POST', { username, password: DEMO_PASSWORD })).status, 200);
  return call;
}
const find = async (call: Awaited<ReturnType<typeof client>>, itemNo: string) =>
  (await call('/products')).data.find((p: any) => p.itemNo === itemNo);

test('the store is public but hides costs, and staff pages need a sign-in', async () => {
  const visitor = await client();
  const list = (await visitor('/shop/products')).data;
  assert.ok(list.length > 10);
  assert.ok(!('cost' in list[0]) && !('supplierNic' in list[0]));
  assert.equal((await visitor('/products')).status, 401);
  assert.equal((await visitor('/sales')).status, 401);
  const cashier = await client('cashier');
  assert.ok(!('cost' in (await cashier('/products')).data[0]));
  for (const url of ['/users', '/audit', '/reports/data?type=profit'])
    assert.equal((await cashier(url)).status, 403, url);
});

test('a sale reduces stock, checks money and can be cancelled by the owner only', async () => {
  const [owner, cashier] = await Promise.all(['owner', 'cashier'].map((u) => client(u)));
  const item = await find(cashier, 'SV-4002');
  assert.equal((await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: item.stock + 1 }] })).status, 409);
  assert.equal((await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: 1 }], method: 'cash', paid: 10 })).status, 400);
  const sale = await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: 2, price: 1 }], discount: 500, paid: 30000, customerPhone: '0771234567' });
  assert.equal(sale.status, 201);
  assert.equal(sale.data.total, item.price * 2 - 500, 'a cashier cannot change the price');
  assert.equal((await find(cashier, 'SV-4002')).stock, item.stock - 2);
  const covered = (await cashier('/warranty?q=0771234567')).data;
  assert.ok(covered[0].covered);
  assert.equal((await cashier(`/warranty?q=${sale.data.billNo}`)).data.length, 1);
  assert.ok((await cashier(`/sales/${sale.data.id}/pdf`)).data.startsWith('%PDF'));
  assert.equal((await cashier(`/sales/${sale.data.id}/void`, 'POST', { reason: 'mistake' })).status, 403);
  assert.equal((await owner(`/sales/${sale.data.id}/void`, 'POST', { reason: 'mistake' })).status, 200);
  assert.equal((await find(cashier, 'SV-4002')).stock, item.stock);
});

test('online orders reserve stock, can be tracked and are collected at the till', async () => {
  const [visitor, cashier] = await Promise.all([client(), client('cashier')]);
  const item = await find(cashier, 'DR-2002');
  const buyer = { name: 'Test Buyer', phone: '0771112222', email: 'buyer@example.test' };
  assert.equal((await visitor('/shop/orders', 'POST', { ...buyer, items: [{ id: item.id, qty: item.stock + 1 }] })).status, 409);
  const order = await visitor('/shop/orders', 'POST', { ...buyer, items: [{ id: item.id, qty: item.stock }] });
  assert.equal(order.status, 201);
  assert.equal((await visitor('/shop/products')).data.find((p: any) => p.id === item.id).available, 0);
  assert.equal((await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: 1 }] })).status, 409, 'reserved units cannot be sold');
  assert.equal((await visitor(`/shop/track?code=${order.data.code}&phone=0000000000`)).status, 404);
  assert.equal((await visitor(`/shop/track?code=${order.data.code}&phone=0771112222`)).data.status, 'new');
  const saved = (await cashier('/orders')).data.find((o: any) => o.code === order.data.code);
  assert.equal((await cashier(`/orders/${saved.id}/status`, 'POST', { status: 'ready' })).status, 200);
  const sale = await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: item.stock }], orderId: saved.id, method: 'card' });
  assert.equal(sale.status, 201);
  assert.equal(sale.data.customerName, 'Test Buyer');
  assert.equal((await visitor(`/shop/track?code=${order.data.code}&phone=0771112222`)).data.status, 'collected');
  const owner = await client('owner');
  assert.ok((await owner('/notifications')).data.items.some((n: any) => n.kind === 'stock' && n.text.startsWith('Out of stock')));
  assert.ok((await owner('/mail')).data.outbox.some((m: any) => m.toEmail === 'buyer@example.test'));
});

test('stock and products are managed by the owner, with safe pictures', async () => {
  const [owner, cashier] = await Promise.all(['owner', 'cashier'].map((u) => client(u)));
  const category = (await owner('/products/categories')).data[0];
  const product = { itemNo: 'NEW-1', name: 'Test item', categoryId: category.id, price: 100, cost: 60, stock: 3, published: 'on' };
  assert.equal((await cashier('/products', 'POST', product)).status, 403);
  const made = await owner('/products', 'POST', product);
  assert.equal(made.status, 201);
  assert.equal((await owner('/products', 'POST', product)).status, 409);
  assert.equal((await owner(`/products/${made.data.id}/stock`, 'POST', { qty: -4, reason: 'x' })).status, 409);
  assert.equal((await owner(`/products/${made.data.id}/stock`, 'POST', { qty: 5, reason: 'Delivery' })).status, 200);
  const picture = (bytes: number[]) => { const f = new FormData(); f.append('file', new Blob([new Uint8Array(bytes)]), 'a.png'); return f; };
  const upload = (body: FormData) => owner(`/products/${made.data.id}/images`, 'POST', body);
  assert.equal((await upload(picture([60, 104, 116, 109, 108]))).status, 400);
  assert.equal((await upload(picture([0x89, 0x50, 0x4e, 0x47, 1, 2]))).status, 400, 'a damaged file is refused');
  const png = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#c00' } }).png().toBuffer();
  assert.equal((await upload(picture([...png]))).status, 200);
  assert.equal((await upload(picture([...png]))).status, 200);
  const photos = (await owner(`/products/${made.data.id}/images`)).data;
  assert.equal((await owner(`/products/${made.data.id}/images/${photos[1].id}/cover`, 'POST')).status, 200);
  assert.equal((await owner(`/products/${made.data.id}/images`)).data[0].id, photos[1].id);
  assert.equal((await owner(`/products/${made.data.id}/images/${photos[0].id}`, 'DELETE')).status, 200);
  const shown = (await owner(`/shop/products/${made.data.id}`)).data;
  assert.equal(shown.photos.length, 1);
  assert.ok(shown.image && !('cost' in shown));
  assert.equal((await owner(`/products/${made.data.id}`, 'DELETE')).status, 200);
  assert.equal((await owner('/products', 'POST', product)).status, 201, 'the item number is free again');
});

test('dashboard, day close and every report work', async () => {
  const [owner, cashier] = await Promise.all(['owner', 'cashier'].map((u) => client(u)));
  assert.ok((await owner('/dashboard')).data.profit !== null);
  assert.equal((await cashier('/dashboard')).data.profit, null);
  for (const type of ['summary', 'sales', 'products', 'stock', 'low', 'days', 'profit']) {
    for (const [format, magic] of [['pdf', '%PDF'], ['xlsx', 'PK'], ['csv', '']]) {
      const res = await owner(`/reports/file?type=${type}&format=${format}`);
      assert.equal(res.status, 200, `${type}.${format}`);
      assert.ok(res.data.replace(/^\ufeff/, '').startsWith(magic), `${type}.${format} content`);
    }
  }
  assert.equal((await owner('/reports/data?type=summary&categoryId=1')).status, 200);
  assert.equal((await cashier('/days', 'POST', { counted: 100 })).status, 201);
  assert.equal((await cashier('/days', 'POST', { counted: 100 })).status, 409);
});

test('delivery orders wait for the transfer, and the bill carries the fee and the email', async () => {
  const [visitor, cashier] = await Promise.all([client(), client('cashier')]);
  const item = await find(cashier, 'TX-4001');
  const buyer = { name: 'Far Buyer', phone: '0773334444', email: 'far@example.test', fulfilment: 'delivery', items: [{ id: item.id, qty: 1 }] };
  assert.equal((await visitor('/shop/orders', 'POST', buyer)).status, 400, 'an address is needed');
  const order = await visitor('/shop/orders', 'POST', { ...buyer, address: '1 Sample Road' });
  assert.equal(order.status, 201);
  assert.equal(order.data.total, item.price + 500);
  const saved = (await cashier('/orders')).data.find((o: any) => o.code === order.data.code);
  const complete = () => cashier('/sales', 'POST', { items: [{ productId: item.id, qty: 1 }], orderId: saved.id, method: 'transfer' });
  assert.equal((await complete()).status, 409);
  assert.equal((await cashier(`/orders/${saved.id}/status`, 'POST', { status: 'ready' })).status, 409);
  assert.equal((await cashier(`/orders/${saved.id}/paid`, 'POST')).status, 200);
  const sale = await complete();
  assert.equal(sale.status, 201);
  assert.equal(sale.data.total, item.price + 500);
  assert.equal(sale.data.customerEmail, 'far@example.test');
  assert.ok((await database.db.one('SELECT 1 AS x FROM email_outbox WHERE sale_id=?', [sale.data.id])));
  const sent: any[] = [];
  setSender(async (mail) => { sent.push(mail); });
  await processOutbox();
  const receipt = sent.find((m) => m.attachments && m.to === 'far@example.test');
  assert.ok(receipt, 'the receipt is sent with its PDF');
  assert.ok(receipt.attachments[0].content.toString('latin1').startsWith('%PDF'));
});

test('reviews show only after the owner publishes them', async () => {
  const [visitor, owner, cashier] = await Promise.all([client(), client('owner'), client('cashier')]);
  const item = await find(cashier, 'SV-4002');
  await cashier('/sales', 'POST', { items: [{ productId: item.id, qty: 1 }], method: 'card', customerPhone: '0775556666' });
  const send = (body: object) => visitor(`/shop/products/${item.id}/reviews`, 'POST', body);
  assert.equal((await send({ name: 'A', rating: 9, comment: 'x' })).status, 400);
  assert.equal((await send({ name: 'A', rating: 5, comment: 'Fits well', phone: '0775556666' })).status, 201);
  assert.equal((await visitor(`/shop/products/${item.id}`)).data.comments.length, 0);
  assert.equal((await cashier('/reviews')).status, 403);
  const review = (await owner('/reviews')).data[0];
  assert.equal(review.verified, 1);
  assert.equal((await owner(`/reviews/${review.id}`, 'PUT', { status: 'published' })).status, 200);
  const page = (await visitor(`/shop/products/${item.id}`)).data;
  assert.equal(page.reviews, 1);
  assert.equal(page.rating, 5);
  assert.ok(!('phone' in page.comments[0]));
});
