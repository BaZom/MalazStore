// Owner home (block 03 decision 14): stock card (pieces + value at cost) and the last operations
// (purchases, latest entered first).
// Sales, drawer and profit cards arrive with blocks 04–06.
import { Hono } from 'hono';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { products, purchaseLines, purchases, suppliers, users } from './db/schema.ts';
import { requireOwner, type AppEnv } from './auth.ts';
import type { HomeSummary } from '../shared/purchasing.ts';

const LAST_OPERATIONS = 6;

export function homeRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requireOwner);

  app.get('/', async (c) => {
    // Negative stock (sold past what was recorded, block 04) counts as 0 pieces and 0 value.
    const [stock] = await db
      .select({
        pieces: sql<number>`coalesce(sum(greatest(${products.onHand}, 0)), 0)::int`,
        value: sql<number>`coalesce(sum(greatest(${products.onHand}, 0)::bigint * ${products.avgCost}), 0)::bigint`,
        products: sql<number>`count(*)::int`,
      })
      .from(products);

    const recent = await db
      .select({
        id: purchases.id,
        number: purchases.number,
        purchasedOn: purchases.purchasedOn,
        byName: users.displayName,
        supplierName: suppliers.name,
        total: purchases.total,
        cancelledAt: purchases.cancelledAt,
      })
      .from(purchases)
      .innerJoin(users, eq(users.id, purchases.createdBy))
      .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .orderBy(desc(purchases.createdAt), desc(purchases.number))
      .limit(LAST_OPERATIONS);
    const lines = recent.length
      ? await db
          .select({ purchaseId: purchaseLines.purchaseId, name: products.name, qty: purchaseLines.qty })
          .from(purchaseLines)
          .innerJoin(products, eq(products.id, purchaseLines.productId))
          .where(inArray(purchaseLines.purchaseId, recent.map((p) => p.id)))
      : [];

    const operations: HomeSummary['operations'] = recent.map(({ cancelledAt, ...p }) => {
      const own = lines.filter((l) => l.purchaseId === p.id);
      return { kind: 'purchase', ...p, names: own.map((l) => l.name).sort(), pieces: own.reduce((n, l) => n + l.qty, 0), cancelled: cancelledAt !== null };
    });

    const summary: HomeSummary = { stock: { pieces: stock!.pieces, value: Number(stock!.value), products: stock!.products }, operations };
    return c.json(summary);
  });

  return app;
}
