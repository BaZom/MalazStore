// Runs once before all tests: rebuilds the test database from the migrations.
import { sql } from 'drizzle-orm';
import { runMigrations } from '../src/server/db/migrate.ts';
import { connectTestDb, testDatabaseUrl } from './test-db.ts';

export default async function setup() {
  const db = connectTestDb();
  try {
    await db.execute(sql`drop schema if exists drizzle cascade`);
    await db.execute(sql`drop schema public cascade`);
    await db.execute(sql`create schema public`);
  } finally {
    await db.$client.end();
  }
  await runMigrations(testDatabaseUrl());
}
