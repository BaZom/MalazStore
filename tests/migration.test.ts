// Migration 0006 (owner adjustments 2026-12-23) on a database that already has data, as the owner's has:
// every existing product gets exactly one shop barcode (old barcodes removed), existing purchases count as
// fully paid, and existing sale lines get the selling price in force at their sale time.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from '../src/server/db/client.ts';
import { isEan13 } from '../src/shared/barcode.ts';
import { connectTestDb, testDatabaseUrl } from './test-db.ts';

const NAME = 'malaz_test_migration';
const url = testDatabaseUrl().replace(/\/[^/?]+(\?|$)/, `/${NAME}$1`);
const admin = connectTestDb();
let folder: string;

beforeAll(async () => {
  await admin.execute(sql.raw(`drop database if exists ${NAME}`));
  await admin.execute(sql.raw(`create database ${NAME}`));
  // The migrations up to 0005 only (what the owner's database had).
  folder = mkdtempSync(join(tmpdir(), 'malaz-migrations-'));
  cpSync('./drizzle', folder, { recursive: true });
  const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter((e) => e.idx <= 5);
  writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(journal));
});

afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await admin.execute(sql.raw(`drop database if exists ${NAME}`));
  await admin.$client.end();
});

describe('migration 0006 on existing data', () => {
  it('gives each product one shop code, marks old purchases paid, sets old sale lines’ selling price', async () => {
    const db = createDb(url);
    try {
      await migrate(db, { migrationsFolder: folder });
      // Data as before 0006: two products (one with two factory barcodes, one with none), a purchase, a sale
      // made after a price change (1,200 → 1,250) and one made before it.
      await db.execute(sql`
        insert into users (id, username, display_name, password_hash, role) values ('00000000-0000-4000-8000-000000000001', 'owner', 'صاحب المحل', 'x', 'owner');
        insert into products (id, name, default_price, min_price, created_at) values
          ('00000000-0000-4000-8000-0000000000a1', 'Oral-B iO9', 125000, 105000, '2026-12-01T09:00:00+02:00'),
          ('00000000-0000-4000-8000-0000000000a2', 'Braun Thermoscan 7', 85000, 75000, '2026-12-01T10:00:00+02:00');
        insert into product_barcodes (barcode, product_id, created_by) values
          ('4210201437963', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001'),
          ('4210201999999', '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001');
        insert into price_history (product_id, kind, price, min_price, source, reason, created_by, created_at) values
          ('00000000-0000-4000-8000-0000000000a1', 'sell', 120000, 105000, 'opening', 'أول سعر', '00000000-0000-4000-8000-000000000001', '2026-12-01T09:00:00+02:00'),
          ('00000000-0000-4000-8000-0000000000a1', 'sell', 125000, 105000, 'manual', 'سعر الشراء زاد', '00000000-0000-4000-8000-000000000001', '2026-12-10T09:00:00+02:00');
        insert into purchases (id, supplier_id, purchased_on, paid_from, total, created_by) values
          ('00000000-0000-4000-8000-0000000000b1', null, '2026-11-30', 'outside', 475000, '00000000-0000-4000-8000-000000000001');
        insert into sales (id, total, cash_received, created_by, created_at) values
          ('00000000-0000-4000-8000-0000000000c1', 110000, 110000, '00000000-0000-4000-8000-000000000001', '2026-12-05T12:00:00+02:00'),
          ('00000000-0000-4000-8000-0000000000c2', 120000, 120000, '00000000-0000-4000-8000-000000000001', '2026-12-11T12:00:00+02:00');
        insert into sale_lines (id, sale_id, product_id, qty, unit_price, unit_cost, min_price, on_hand_before, below_min_price) values
          ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000a1', 1, 110000, 95000, 105000, 5, false),
          ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000a1', 1, 120000, 95000, 105000, 4, false);
      `);

      await migrate(db, { migrationsFolder: './drizzle' });

      const codes = (await db.execute<{ product_id: string; barcode: string }>(sql`select product_id, barcode from product_barcodes order by barcode`)).rows;
      expect(codes.map((c) => c.product_id)).toEqual(['00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2']); // by created_at
      expect(codes.map((c) => c.barcode)).toEqual(['2000000000015', '2000000000022']);
      for (const c of codes) expect(isEan13(c.barcode)).toBe(true);
      // The next product continues the numbers.
      expect((await db.execute<{ n: string }>(sql`select nextval('shop_barcode_seq')::text as n`)).rows[0]!.n).toBe('3');

      const columns = (await db.execute<{ column_name: string }>(sql`select column_name from information_schema.columns where table_name = 'products'`)).rows.map((r) => r.column_name);
      expect(columns).not.toContain('min_price');

      const [purchase] = (await db.execute<{ paid_now: number; due_on: string | null }>(sql`select paid_now, due_on from purchases`)).rows;
      expect(purchase).toEqual({ paid_now: 475000, due_on: null });

      const lines = (await db.execute<{ id: string; list_price: number; below_list_price: boolean }>(sql`select id, list_price, below_list_price from sale_lines order by id`)).rows;
      expect(lines).toEqual([
        { id: '00000000-0000-4000-8000-0000000000d1', list_price: 120000, below_list_price: true }, // 5 Dec: 1,200 in force, sold 1,100
        { id: '00000000-0000-4000-8000-0000000000d2', list_price: 125000, below_list_price: true }, // 11 Dec: 1,250 in force, sold 1,200
      ]);
    } finally {
      await db.$client.end();
    }
  });
});
