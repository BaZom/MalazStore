import '../src/server/env.ts';
import { sql } from 'drizzle-orm';
import { createDb } from '../src/server/db/client.ts';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL (see .env.example)');
  if (!/test/.test(url)) throw new Error('TEST_DATABASE_URL must point to a test database (name containing "test")');
  return url;
}

export function connectTestDb() {
  return createDb(testDatabaseUrl());
}

/** Empties every table, keeping the schema. */
export async function clearTables(db: ReturnType<typeof createDb>) {
  await db.execute(sql`truncate table sessions, daily_closes, supplier_payments, sale_lines, sales, stock_movements, purchase_lines, purchases, price_history, product_barcodes, products, suppliers, users restart identity cascade`);
}
