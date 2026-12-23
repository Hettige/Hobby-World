import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { config, root } from './config.ts';
import { requireUser } from './auth.ts';
import { HttpError } from './util.ts';
import { auth } from './routes/auth.ts';
import { shop } from './routes/shop.ts';
import { products } from './routes/products.ts';
import { sales, warranty, orders } from './routes/sales.ts';
import { reports } from './routes/reports.ts';
import { overview } from './routes/overview.ts';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Take the client address and protocol from a reverse proxy on this machine.
  app.set('trust proxy', 'loopback');
  app.use((_req, res, next) => {
    res.set({
      ...(config.appUrl.startsWith('https:') ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'",
    });
    next();
  });
  // Cross-site pages cannot set a custom header without a CORS preflight, which is never granted.
  app.use('/api', (req, _res, next) => {
    if (req.method !== 'GET' && req.get('x-requested-with') !== 'hw-app') throw new HttpError(403, 'Request rejected.');
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/auth', auth);
  app.use('/api/shop', (req, _res, next) => { req.body ??= {}; next(); }, shop, () => { throw new HttpError(404, 'Not found.'); });
  app.use('/api', requireUser);
  app.use((req, _res, next) => { req.body ??= {}; next(); });
  app.use('/api/products', products);
  app.use('/api/sales', sales);
  app.use('/api/warranty', warranty);
  app.use('/api/orders', orders);
  app.use('/api/reports', reports);
  app.use('/api', overview);
  app.use('/api', () => { throw new HttpError(404, 'Not found.'); });

  const dist = path.join(root, 'client', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError)
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Pictures must be 8 MB or smaller.' : err.message });
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
  });
  return app;
}
