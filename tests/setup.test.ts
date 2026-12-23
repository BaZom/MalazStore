// Block 00 "done when": migrations build the database, the December base data loads,
// the barcode rule holds (owner adjustments 2026-12-23: one shop barcode per product), and the server answers
// its health check.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { verify } from '@node-rs/argon2';
import { seed, SEED } from '../src/server/db/seed.ts';
import { productBarcodes, products, suppliers, users } from '../src/server/db/schema.ts';
import { isEan13 } from '../src/shared/barcode.ts';
import { createApp } from '../src/server/app.ts';
import { clearTables, connectTestDb } from './test-db.ts';

const db = connectTestDb();

beforeAll(async () => {
  await clearTables(db);
  await seed(db, 'test-password');
});

afterAll(async () => {
  await db.$client.end();
});

describe('December base data', () => {
  it('has the owner and two employees; only the owner sees costs', async () => {
    const all = await db.select().from(users);
    expect(all.map((u) => u.username).sort()).toEqual(['ahmed', 'mohamed', 'owner']);
    const owner = all.find((u) => u.username === 'owner')!;
    expect(owner.role).toBe('owner');
    expect(owner.canViewCosts).toBe(true);
    for (const e of all.filter((u) => u.role === 'employee')) {
      expect(e.canViewCosts).toBe(false);
      expect(e.canSell).toBe(true);
    }
    expect(await verify(owner.passwordHash, 'test-password')).toBe(true);
  });

  it('has both suppliers', async () => {
    const all = await db.select().from(suppliers);
    expect(all.map((s) => s.name).sort()).toEqual(SEED.suppliers.map((s) => s.name).sort());
  });

  it('has the three products at their 1 Dec prices (piasters) and no stock yet', async () => {
    const all = await db.select().from(products);
    const byName = Object.fromEntries(all.map((p) => [p.name, p]));
    expect(byName['Oral-B iO9']).toMatchObject({ defaultPrice: 120_000, onHand: 0 });
    expect(byName['Ugreen Tracker']).toMatchObject({ defaultPrice: 20_000, onHand: 0 });
    expect(byName['Braun Thermoscan 7']).toMatchObject({ defaultPrice: 85_000, onHand: 0 });
    expect(byName['Oral-B iO9']).not.toHaveProperty('minPrice'); // removed 2026-12-23
  });

  it('gives each seeded product one shop barcode (EAN-13 starting with 2)', async () => {
    const rows = await db.select({ name: products.name, barcode: productBarcodes.barcode }).from(products).innerJoin(productBarcodes, eq(productBarcodes.productId, products.id));
    expect(rows).toHaveLength(SEED.products.length);
    for (const { barcode } of rows) {
      expect(barcode).toMatch(/^20\d{11}$/);
      expect(isEan13(barcode)).toBe(true);
    }
  });

  it('never gives one barcode to two products, nor two barcodes to one product', async () => {
    const [owner] = await db.select().from(users).where(eq(users.username, 'owner'));
    const all = await db.select().from(products);
    const io9 = all.find((p) => p.name === 'Oral-B iO9')!;
    const braun = all.find((p) => p.name === 'Braun Thermoscan 7')!;
    const [io9Code] = await db.select().from(productBarcodes).where(eq(productBarcodes.productId, io9.id));

    await expect(db.insert(productBarcodes).values({ barcode: io9Code!.barcode, productId: braun.id, createdBy: owner!.id })).rejects.toThrow();
    await expect(db.insert(productBarcodes).values({ barcode: '2999999999994', productId: io9.id, createdBy: owner!.id })).rejects.toThrow();
  });

  it('refuses to seed a database that already has users', async () => {
    await expect(seed(db, 'x')).rejects.toThrow(/already has users/);
  });
});

describe('server', () => {
  it('answers the health check with the database up', async () => {
    const res = await createApp(db).request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: true });
  });
});
