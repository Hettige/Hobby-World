import { db } from '../db.ts';
import { productSelect } from '../store.ts';
import { date, day, fail, id, oneOf } from '../util.ts';
import { billNo, money, PAYMENTS, REPORTS, reportsFor, ROLES, WARRANTIES } from '../../shared/constants.ts';
import type { ReportType, User } from '../../shared/constants.ts';

export interface Section { title: string; columns: string[]; rows: (string | number)[][]; widths: number[] }
export interface Report {
  type: ReportType; title: string; generatedBy: string; generatedAt: string; filters: string[];
  summary: [string, string | number][]; sections: Section[];
}

/** One description of a report, rendered to the screen, PDF, Excel and CSV. */
export async function buildReport(query: Record<string, unknown>, user: User): Promise<Report> {
  const type = oneOf(query.type ?? 'summary', Object.keys(REPORTS) as ReportType[], 'report');
  if (!reportsFor(user.role).includes(type)) fail(403, 'You do not have permission to run that report.');
  const pick = (key: string) => (typeof query[key] === 'string' && query[key] ? (query[key] as string) : '');
  const from = pick('from') && date(pick('from'), 'From date');
  const to = pick('to') && date(pick('to'), 'To date');
  if (from && to && to < from) fail(400, 'The "to" date cannot be before the "from" date.');
  const category = pick('categoryId') ? id(pick('categoryId')) : 0;
  const method = pick('method') && oneOf(pick('method'), Object.keys(PAYMENTS), 'payment method');
  const cashier = pick('cashierId') ? id(pick('cashierId')) : 0;
  const stockOnly = type === 'stock' || type === 'low';

  const report: Report = {
    type, title: REPORTS[type], filters: [], summary: [], sections: [],
    generatedBy: `${user.name} (${ROLES[user.role]})`,
    generatedAt: new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
  };
  if (!stockOnly && (from || to)) report.filters.push(`Dates ${from || 'any'} to ${to || 'any'}`);
  if (category && type !== 'days') {
    const c = await db.one('SELECT name FROM categories WHERE id=?', [category]);
    report.filters.push(`Category: ${c?.name ?? category}`);
  }
  const range = (column: string) => ({
    sql: ` AND (?='' OR ${column}>=?) AND (?='' OR ${column}<DATE_ADD(?, INTERVAL 1 DAY))`,
    params: [from, from || '1970-01-01', to, to || '1970-01-01'],
  });

  if (stockOnly) {
    let rows = await db.all(`${productSelect} WHERE p.active=1 AND (?=0 OR p.category_id=?) ORDER BY c.name, p.name`, [category, category]);
    if (type === 'low') rows = rows.filter((p) => p.stock <= p.reorderLevel);
    const value = rows.reduce((n, p) => n + p.stock * p.price, 0);
    report.summary = [['Products', rows.length], ['Units', rows.reduce((n, p) => n + p.stock, 0)], ['Selling value', money(value)]];
    if (user.role === 'owner') report.summary.push(['Cost value', money(rows.reduce((n, p) => n + p.stock * p.cost, 0))]);
    report.sections = [{
      title: type === 'low' ? 'At or below reorder level' : 'Stock', widths: [16, 34, 18, 9, 9, 9, 14],
      columns: ['Item number', 'Name', 'Category', 'In stock', 'Reserved', 'Reorder at', 'Price'],
      rows: rows.map((p) => [p.itemNo, p.name, p.category, p.stock, Number(p.reserved), p.reorderLevel, p.price]),
    }];
    return report;
  }

  if (type === 'days') {
    const r = range('d.day');
    const rows = await db.all(`SELECT d.*, u.name FROM day_closes d JOIN users u ON u.id=d.user_id WHERE 1=1 ${r.sql} ORDER BY d.day`, r.params);
    report.summary = [['Days', rows.length], ['Sales', money(rows.reduce((n, d) => n + d.total, 0))],
      ['Cash difference', money(rows.reduce((n, d) => n + d.counted - d.cash, 0))]];
    report.sections = [{ title: 'Closings', columns: ['Date', 'Bills', 'Total', 'Cash sales', 'Counted', 'Difference', 'Closed by', 'Note'],
      widths: [12, 7, 14, 14, 14, 12, 16, 30],
      rows: rows.map((d) => [d.day, d.bills, d.total, d.cash, d.counted, Math.round((d.counted - d.cash) * 100) / 100, d.name, d.note]) }];
    return report;
  }

  const r = range('s.created_at');
  const where = `s.voided=0 ${r.sql} AND (?='' OR s.method=?) AND (?=0 OR s.user_id=?)`;
  const params = [...r.params, method, method, cashier, cashier];
  if (method) report.filters.push(`Payment: ${PAYMENTS[method as keyof typeof PAYMENTS]}`);
  if (cashier) report.filters.push(`Cashier: ${(await db.one('SELECT name FROM users WHERE id=?', [cashier]))?.name ?? cashier}`);
  const lines = await db.all(`SELECT i.sale_id AS saleId, i.name, i.item_no AS itemNo, i.qty, i.price, i.cost, i.warranty_months AS warranty,
    c.name AS category, DATE(s.created_at) AS day, s.created_at AS at FROM sale_items i JOIN sales s ON s.id=i.sale_id
    JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id
    WHERE ${where} AND (?=0 OR p.category_id=?) ORDER BY s.id, i.id`, [...params, category, category]);
  const bills = await db.all(`SELECT s.id, s.created_at AS at, s.customer_name AS customer, s.customer_phone AS phone, s.method,
    s.discount, s.total, u.name AS cashier FROM sales s JOIN users u ON u.id=s.user_id WHERE ${where} ORDER BY s.id`, params);
  const listed = category ? bills.filter((b) => lines.some((l) => l.saleId === b.id)) : bills;

  const sum = (rows: any[], f: (x: any) => number) => Math.round(rows.reduce((n, x) => n + f(x), 0) * 100) / 100;
  // With a category filter only those lines count; bill discounts are not split between categories.
  const revenue = category ? sum(lines, (l) => l.qty * l.price) : sum(listed, (b) => b.total);
  const discounts = category ? 0 : sum(listed, (b) => b.discount);
  const group = <T,>(rows: T[], key: (x: T) => string) => rows.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, T[]>());
  report.summary = [['Bills', listed.length], ['Units sold', sum(lines, (l) => l.qty)], ['Sales', money(revenue)], ['Discounts', money(discounts)]];

  if (type === 'sales') {
    report.sections = [{ title: 'Bills', columns: ['Bill', 'Date and time', 'Customer', 'Mobile', 'Payment', 'Cashier', 'Discount', 'Total'],
      widths: [12, 17, 22, 13, 13, 18, 11, 13],
      rows: listed.map((b) => [billNo(b.id), b.at.slice(0, 16), b.customer || '-', b.phone || '-', PAYMENTS[b.method as keyof typeof PAYMENTS], b.cashier, b.discount,
        category ? sum(lines.filter((l) => l.saleId === b.id), (l) => l.qty * l.price) : b.total]) }];
  } else if (type === 'products') {
    report.sections = [{ title: 'Best sellers', columns: ['Item number', 'Name', 'Category', 'Units', 'Sales'], widths: [16, 36, 20, 8, 16],
      rows: [...group(lines, (l) => `${l.itemNo}\n${l.name}`).values()]
        .map((g) => [g[0].itemNo, g[0].name, g[0].category, sum(g, (l) => l.qty), sum(g, (l) => l.qty * l.price)] as (string | number)[])
        .sort((a, b) => Number(b[3]) - Number(a[3]) || Number(b[4]) - Number(a[4])) }];
  } else if (type === 'profit') {
    const cost = sum(lines, (l) => l.qty * l.cost);
    report.summary = [['Sales', money(revenue)], ['Cost of goods', money(cost)], ['Discounts', money(discounts)], ['Gross profit', money(revenue - cost)]];
    report.sections = [{ title: 'By category', columns: ['Category', 'Units', 'Line value', 'Cost', 'Margin before discounts'], widths: [30, 10, 18, 18, 22],
      rows: [...group(lines, (l) => l.category)].map(([name, g]) => [name, sum(g, (l) => l.qty), sum(g, (l) => l.qty * l.price),
        sum(g, (l) => l.qty * l.cost), sum(g, (l) => l.qty * (l.price - l.cost))]) }];
  } else {
    report.sections = [
      { title: 'By day', columns: ['Date', 'Bills', 'Units', 'Sales'], widths: [20, 12, 12, 20],
        rows: [...group(lines, (l) => l.day)].map(([d, g]) => [d, new Set(g.map((l) => l.saleId)).size, sum(g, (l) => l.qty),
          category ? sum(g, (l) => l.qty * l.price) : sum(listed.filter((b) => b.at.slice(0, 10) === d), (b) => b.total)]) },
      { title: 'By category', columns: ['Category', 'Units', 'Line value'], widths: [34, 12, 20],
        rows: [...group(lines, (l) => l.category)].map(([name, g]) => [name, sum(g, (l) => l.qty), sum(g, (l) => l.qty * l.price)]) },
      { title: 'By payment method', columns: ['Payment', 'Bills', 'Total'], widths: [34, 12, 20],
        rows: category ? [] : [...group(listed, (b) => b.method)].map(([m, g]) => [PAYMENTS[m as keyof typeof PAYMENTS], g.length, sum(g, (b) => b.total)]) },
    ].filter((s) => s.title !== 'By payment method' || !category);
  }
  return report;
}
