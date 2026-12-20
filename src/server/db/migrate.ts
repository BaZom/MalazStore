// Applies the SQL migrations in ./drizzle. Usage: npm run db:migrate
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client.ts';

export async function runMigrations(url: string) {
  const db = createDb(url);
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
  } finally {
    await db.$client.end();
  }
}

if (import.meta.main) {
  const { env } = await import('../env.ts');
  await runMigrations(env.databaseUrl());
  console.log('Migrations applied.');
}
