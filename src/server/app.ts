import { Hono } from 'hono';
import { sql } from 'drizzle-orm';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Db } from './db/client.ts';
import { authRoutes, requireLogin, type AppEnv } from './auth.ts';
import { employeeRoutes } from './employees.ts';
import { productRoutes } from './products.ts';
import { supplierRoutes } from './suppliers.ts';
import { purchaseRoutes } from './purchases.ts';
import { homeRoutes } from './home.ts';
import { saleRoutes } from './sales.ts';
import { dailyCloseRoutes } from './daily-close.ts';
import { returnRoutes } from './returns.ts';
import { stockCountRoutes } from './stock-counts.ts';
import { historyRoutes } from './history.ts';
import { alertRoutes } from './alerts.ts';

// The only API routes that work without logging in.
const PUBLIC = new Set(['/api/health', '/api/login', '/api/logout']);

export function createApp(db: Db, options: { serveClient?: boolean } = {}) {
  const app = new Hono<AppEnv>();

  const login = requireLogin(db);
  app.use('/api/*', (c, next) => (PUBLIC.has(c.req.path) ? next() : login(c, next)));

  app.get('/api/health', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true, db: true });
    } catch {
      return c.json({ ok: false, db: false }, 503);
    }
  });

  app.route('/api', authRoutes(db));
  app.route('/api/employees', employeeRoutes(db));
  app.route('/api/products', productRoutes(db));
  app.route('/api/suppliers', supplierRoutes(db));
  app.route('/api/purchases', purchaseRoutes(db));
  app.route('/api/sales', saleRoutes(db));
  app.route('/api/returns', returnRoutes(db));
  app.route('/api/stock-counts', stockCountRoutes(db));
  app.route('/api/history', historyRoutes(db));
  app.route('/api/alerts', alertRoutes(db));
  app.route('/api/daily-close', dailyCloseRoutes(db));
  app.route('/api/home', homeRoutes(db));

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  if (options.serveClient) {
    // Production: the built app, with index.html for every other path (the app picks the screen).
    app.use('/*', serveStatic({ root: './dist/client' }));
    app.get('/*', serveStatic({ path: './dist/client/index.html' }));
  }

  return app;
}
