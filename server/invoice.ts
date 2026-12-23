// The bill and its warranty slip, as one A5 PDF. The built-in fonts cover Latin text only.
import PDFDocument from 'pdfkit';
import { loadSale } from './sale.ts';
import { settings } from './store.ts';
import { money, PAYMENTS, WARRANTIES } from '../shared/constants.ts';

export async function saleInvoice(saleId: number): Promise<{ filename: string; content: Buffer }> {
  const sale = await loadSale(saleId);
  const shop = await settings();
  const latin = (s: unknown) => String(s).replace(/[^\x20-\x7e\xa0-\xff\n]/g, '');
  const doc = new PDFDocument({ size: 'A5', margin: 32 });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve) => { doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); });
  const width = doc.page.width - 64;
  const rule = () => doc.moveTo(32, doc.y + 2).lineTo(32 + width, doc.y + 2).strokeColor('#bbb').stroke().moveDown(0.5);
  const heading = (title: string) => {
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#8c1c13').text(latin(shop.shopName), 32, doc.y, { width, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#333').text(latin(`${shop.address}\n${shop.phone}`), { width, align: 'center' });
    doc.moveDown().font('Helvetica-Bold').fontSize(11).text(`${title} ${sale.billNo}${sale.voided ? '  (CANCELLED)' : ''}`, { width });
    doc.font('Helvetica').fontSize(9).text(latin(`${sale.createdAt.slice(0, 16)}   Served by ${sale.cashier}`), { width });
    if (sale.customerName || sale.customerPhone) doc.text(latin(`Customer: ${sale.customerName} ${sale.customerPhone}`), { width });
    doc.moveDown();
    rule();
  };

  heading('Bill');
  for (const i of sale.items) {
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#333').text(latin(i.name), 32, y, { width: width - 90 });
    doc.font('Helvetica').fontSize(8).fillColor('#666').text(latin(`${i.qty} x ${money(i.price)} | ${i.itemNo}${i.serial ? ` | ${i.serial}` : ''}`), { width: width - 90 });
    const bottom = doc.y;
    doc.fontSize(9).fillColor('#333').text(money(i.qty * i.price), 32 + width - 90, y, { width: 90, align: 'right' });
    doc.x = 32;
    doc.y = bottom + 4;
  }
  rule();
  const totals: [string, number][] = [['Sub total', sale.subtotal], ['Discount', sale.discount]];
  if (sale.deliveryFee > 0) totals.push(['Delivery', sale.deliveryFee]);
  totals.push(['TOTAL', sale.total], [PAYMENTS[sale.method as keyof typeof PAYMENTS], sale.paid], ['Balance', sale.paid - sale.total]);
  for (const [label, value] of totals) {
    const y = doc.y, big = label === 'TOTAL';
    doc.font(big ? 'Helvetica-Bold' : 'Helvetica').fontSize(big ? 11 : 9).fillColor('#333').text(label, 32, y);
    doc.text(money(value), 32 + width - 150, y, { width: 150, align: 'right' });
    doc.x = 32;
  }
  doc.moveDown().font('Helvetica').fontSize(8).text(latin(shop.billFooter), 32, doc.y, { width, align: 'center' });

  doc.addPage();
  heading('Warranty slip');
  for (const i of sale.items) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#333').text(latin(i.name), 32, doc.y, { width });
    doc.font('Helvetica').fontSize(8).fillColor('#555').text(latin(`Item ${i.itemNo}${i.serial ? `   Serial ${i.serial}` : ''}   Qty ${i.qty}\n`
      + (i.warrantyMonths ? `Warranty ${WARRANTIES[i.warrantyMonths]}, valid until ${i.expires}` : 'No warranty on this item')), { width });
    doc.moveDown(0.6);
  }
  rule();
  doc.font('Helvetica').fontSize(8).fillColor('#333').text(latin(shop.warrantyTerms), 32, doc.y, { width });
  doc.moveDown(3).text('......................................\nShop signature and seal', { width });
  doc.end();
  return { filename: `${sale.billNo}.pdf`, content: await done };
}
