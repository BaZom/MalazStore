// Block 00 "done when": migrations build the database, the December base data loads,
// the barcode rule holds, and the server answers its health check.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { verify } from '@node-rs/argon2';
import { seed, SEED } from '../src/server/db/seed.ts';
import { productBarcodes, products, suppliers, users } from '../src/server/db/schema.ts';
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
    expect(byName['Oral-B iO9']).toMatchObject({ defaultPrice: 120_000, minPrice: 105_000, onHand: 0 });
    expect(byName['Ugreen Tracker']).toMatchObject({ defaultPrice: 20_000, minPrice: 17_000, onHand: 0 });
    expect(byName['Braun Thermoscan 7']).toMatchObject({ defaultPrice: 85_000, minPrice: 75_000, onHand: 0 });
  });

  it('finds a product by barcode', async () => {
    const [row] = await db
      .select({ name: products.name })
      .from(productBarcodes)
      .innerJoin(products, eq(products.id, productBarcodes.productId))
      .where(eq(productBarcodes.barcode, '4210201437963'));
    expect(row?.name).toBe('Oral-B iO9');
  });

  it('lets a product have a second barcode but never gives one barcode to two products', async () => {
    const [owner] = await db.select().from(users).where(eq(users.username, 'owner'));
    const all = await db.select().from(products);
    const io9 = all.find((p) => p.name === 'Oral-B iO9')!;
    const braun = all.find((p) => p.name === 'Braun Thermoscan 7')!;

    await db.insert(productBarcodes).values({ barcode: '4210201437970', productId: io9.id, createdBy: owner!.id });
    await expect(
      db.insert(productBarcodes).values({ barcode: '4210201437970', productId: braun.id, createdBy: owner!.id }),
    ).rejects.toThrow();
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
