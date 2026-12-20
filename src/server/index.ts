import { serve } from '@hono/node-server';
import { env } from './env.ts';
import { createDb } from './db/client.ts';
import { createApp } from './app.ts';

const db = createDb(env.databaseUrl());
const app = createApp(db, { serveClient: process.env.NODE_ENV === 'production' });

serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`Malaz Store API on http://localhost:${info.port}`);
});
