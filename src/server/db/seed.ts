// Base data from the December 2026 example story (BUILD_PLAN.md §4): the shop as it is on 1 Dec,
// before any stock is entered. Stock, purchases and sales are added by each block's own tests.
// Usage: npm run db:seed  (refuses to run if there are already users — never seed a real shop.)
import { hash } from '@node-rs/argon2';
import { count } from 'drizzle-orm';
import { createDb, type Db } from './client.ts';
import { priceHistory, productBarcodes, products, suppliers, users } from './schema.ts';

export const SEED = {
  users: [
    { username: 'owner', displayName: 'صاحب المحل', role: 'owner' as const },
    { username: 'ahmed', displayName: 'أحمد محمد', role: 'employee' as const },
    { username: 'mohamed', displayName: 'محمد عمر', role: 'employee' as const },
  ],
  suppliers: [
    { name: 'النيل للإلكترونيات', area: 'العتبة' },
    { name: 'مخزن الهدى', area: 'الموسكي' },
  ],
  // Prices in piasters, as on 1 Dec (iO9 is raised to 1,250 on 10 Dec).
  products: [
    { name: 'Oral-B iO9', altName: 'فرشاة أورال بي', category: 'العناية الشخصية', defaultPrice: 120_000, minPrice: 105_000, barcode: '4210201437963' },
    { name: 'Ugreen Tracker', altName: 'جهاز تتبع يوجرين', category: 'إكسسوارات موبايل', defaultPrice: 20_000, minPrice: 17_000, barcode: '6957303861231' },
    { name: 'Braun Thermoscan 7', altName: 'ترمومتر براون', category: 'أجهزة صحية', defaultPrice: 85_000, minPrice: 75_000, barcode: '4022167700124' },
  ],
  /** Each product's first selling price is recorded as of opening day (price history starts on 1 Dec). */
  openingDay: new Date('2026-12-01T09:00:00+02:00'),
  openingReason: 'أول سعر على السيستم',
};

export async function seed(db: Db, password: string) {
  const [existing] = await db.select({ n: count() }).from(users);
  if (existing && existing.n > 0) throw new Error('Database already has users; seed only runs on an empty database.');

  const passwordHash = await hash(password);

  await db.transaction(async (tx) => {
    const insertedUsers = await tx
      .insert(users)
      .values(
        SEED.users.map((u) => ({
          ...u,
          passwordHash,
          // The owner can always do everything; employees keep the defaults (sell + daily close).
          ...(u.role === 'owner' && { canPurchase: true, canAddProducts: true, canReturn: true, canStockCount: true, canViewCosts: true }),
        })),
      )
      .returning({ id: users.id, role: users.role });
    const owner = insertedUsers.find((u) => u.role === 'owner')!;

    await tx.insert(suppliers).values(SEED.suppliers);

    for (const { barcode, ...p } of SEED.products) {
      const [product] = await tx.insert(products).values(p).returning({ id: products.id });
      await tx.insert(productBarcodes).values({ barcode, productId: product!.id, createdBy: owner.id });
      await tx.insert(priceHistory).values({
        productId: product!.id,
        kind: 'sell',
        price: p.defaultPrice,
        minPrice: p.minPrice,
        source: 'opening',
        reason: SEED.openingReason,
        createdBy: owner.id,
        createdAt: SEED.openingDay,
      });
    }
  });
}

if (import.meta.main) {
  const { env } = await import('../env.ts');
  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error('Set SEED_PASSWORD in .env (development only).');
  const db = createDb(env.databaseUrl());
  try {
    await seed(db, password);
    console.log('Seeded: 3 users, 2 suppliers, 3 products.');
  } finally {
    await db.$client.end();
  }
}
