import { Hono } from 'hono';
import { sql } from 'drizzle-orm';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Db } from './db/client.ts';

export function createApp(db: Db, options: { serveClient?: boolean } = {}) {
  const app = new Hono();

  app.get('/api/health', async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true, db: true });
    } catch {
      return c.json({ ok: false, db: false }, 503);
    }
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  if (options.serveClient) {
    // Production: the built app, with index.html for every other path (the app picks the screen).
    app.use('/*', serveStatic({ root: './dist/client' }));
    app.get('/*', serveStatic({ path: './dist/client/index.html' }));
  }

  return app;
}
