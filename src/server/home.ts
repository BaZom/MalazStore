// Owner home (block 03 decision 14): stock card (pieces + value at cost) and the last operations.
// Sales, drawer and profit cards arrive with blocks 04–06.
import { Hono } from 'hono';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, products, purchaseLines, purchases, stockMovements, suppliers, users } from './db/schema.ts';
import { requireOwner, type AppEnv } from './auth.ts';
import { OPENING_FIX_REASON } from './ledger.ts';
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
      .select({ id: purchases.id, number: purchases.number, at: purchases.createdAt, byName: users.displayName, supplierName: suppliers.name, total: purchases.total, cancelledAt: purchases.cancelledAt })
      .from(purchases)
      .innerJoin(users, eq(users.id, purchases.createdBy))
      .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .orderBy(desc(purchases.createdAt), desc(purchases.number))
      .limit(LAST_OPERATIONS);
    const lines = recent.length
      ? await db
          .select({ purchaseId: purchaseLines.purchaseId, name: products.name, qty: purchaseLines.qty })
          .from(purchaseLines)
          .innerJoin(products, eq(products.id, purchaseLines.productId))
          .where(inArray(purchaseLines.purchaseId, recent.map((p) => p.id)))
      : [];

    // Opening saves: rows written in one transaction share their created_at, so each save is one operation.
    const openings = await db
      .select({
        at: priceHistory.createdAt,
        byName: users.displayName,
        products: sql<number>`count(*)::int`,
        pieces: sql<number>`coalesce(sum(${stockMovements.qtyDelta}), 0)::int`,
        value: sql<number>`coalesce(sum(${stockMovements.qtyDelta}::bigint * ${stockMovements.unitCost}), 0)::bigint`,
        correction: sql<boolean>`coalesce(bool_or(${priceHistory.reason} = ${OPENING_FIX_REASON}), false)`,
      })
      .from(priceHistory)
      .innerJoin(users, eq(users.id, priceHistory.createdBy))
      .leftJoin(stockMovements, eq(stockMovements.sourceId, priceHistory.id))
      .where(and(eq(priceHistory.kind, 'cost'), eq(priceHistory.source, 'opening')))
      .groupBy(priceHistory.createdAt, users.displayName)
      .orderBy(desc(priceHistory.createdAt))
      .limit(LAST_OPERATIONS);

    const operations: HomeSummary['operations'] = [
      ...recent.map((p) => {
        const own = lines.filter((l) => l.purchaseId === p.id);
        return {
          kind: 'purchase' as const,
          id: p.id,
          number: p.number,
          at: p.at.toISOString(),
          byName: p.byName,
          supplierName: p.supplierName,
          names: own.map((l) => l.name).sort(),
          pieces: own.reduce((n, l) => n + l.qty, 0),
          total: p.total,
          cancelled: p.cancelledAt !== null,
        };
      }),
      ...openings.map((o) => ({ kind: 'opening' as const, at: o.at.toISOString(), byName: o.byName, products: o.products, pieces: o.pieces, value: Number(o.value), correction: o.correction })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, LAST_OPERATIONS);

    const summary: HomeSummary = { stock: { pieces: stock!.pieces, value: Number(stock!.value), products: stock!.products }, operations };
    return c.json(summary);
  });

  return app;
}
