import { Router } from 'express';
import { db } from '../db.ts';
import { audit, day, oneOf } from '../util.ts';
import { buildReport } from '../reports/build.ts';
import { toCsv, toExcel, toPdf } from '../reports/render.ts';

export const reports = Router();
reports.get('/people', async (_req, res) => { res.json(await db.all('SELECT id, name FROM users ORDER BY name')); });
reports.get('/data', async (req, res) => { res.json(await buildReport(req.query, req.user)); });
reports.get('/file', async (req, res) => {
  const format = oneOf(req.query.format, ['pdf', 'xlsx', 'csv'], 'format');
  const report = await buildReport(req.query, req.user);
  const body = format === 'pdf' ? await toPdf(report) : format === 'xlsx' ? await toExcel(report) : toCsv(report);
  await audit(req.user.id, 'report-export', `${report.title} (${format})`);
  res.attachment(`Hobby-World-${report.type}-${day()}.${format}`).send(body);
});
