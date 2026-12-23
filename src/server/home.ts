// Owner home (block 03 decision 14, block 04 decision 18): stock card (pieces + value at cost), today's sales
// (count + total), what should be in the drawer today (the daily close's own numbers) and the last operations
// (purchases and sales, latest entered first). The profit card arrives with block 06.
// Employee home: "my sales today" (count + total) for the logged-in user.
import { Hono } from 'hono';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { products, purchaseLines, purchases, saleLines, sales, suppliers, users } from './db/schema.ts';
import { requireOwner, type AppEnv } from './auth.ts';
import { drawerNumbers, loadClose, onCairoDay } from './daily-close.ts';
import { cairoToday, type HomeSummary } from '../shared/purchasing.ts';
import type { TodaySales } from '../shared/sales.ts';

const LAST_OPERATIONS = 6;

/** Count and total of the sales sold on this Cairo day (by sale time, decision 8), optionally one user's. */
async function salesOn(db: Db, day: string, userId?: string): Promise<TodaySales> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${sales.total}), 0)::bigint` })
    .from(sales)
    .where(userId ? and(onCairoDay(sales.createdAt, day), eq(sales.createdBy, userId)) : onCairoDay(sales.createdAt, day));
  return { count: row!.count, total: Number(row!.total) };
}

export function homeRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  app.get('/', requireOwner, async (c) => {
    // Negative stock (sold past what was recorded) counts as 0 pieces and 0 value.
    const [stock] = await db
      .select({
        pieces: sql<number>`coalesce(sum(greatest(${products.onHand}, 0)), 0)::int`,
        value: sql<number>`coalesce(sum(greatest(${products.onHand}, 0)::bigint * ${products.avgCost}), 0)::bigint`,
        products: sql<number>`count(*)::int`,
      })
      .from(products);

    const today = cairoToday();
    const recentPurchases = await db
      .select({
        id: purchases.id,
        number: purchases.number,
        purchasedOn: purchases.purchasedOn,
        byName: users.displayName,
        supplierName: suppliers.name,
        total: purchases.total,
        cancelledAt: purchases.cancelledAt,
        enteredAt: purchases.createdAt,
      })
      .from(purchases)
      .innerJoin(users, eq(users.id, purchases.createdBy))
      .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .orderBy(desc(purchases.createdAt), desc(purchases.number))
      .limit(LAST_OPERATIONS);
    const purchaseRows = recentPurchases.length
      ? await db
          .select({ purchaseId: purchaseLines.purchaseId, name: products.name, qty: purchaseLines.qty })
          .from(purchaseLines)
          .innerJoin(products, eq(products.id, purchaseLines.productId))
          .where(inArray(purchaseLines.purchaseId, recentPurchases.map((p) => p.id)))
      : [];

    // Sales are "entered" when the server got them (an offline sale arrives later than its sale time).
    const recentSales = await db
      .select({ id: sales.id, number: sales.number, at: sales.createdAt, byName: users.displayName, total: sales.total, enteredAt: sales.receivedAt })
      .from(sales)
      .innerJoin(users, eq(users.id, sales.createdBy))
      .orderBy(desc(sales.receivedAt), desc(sales.number))
      .limit(LAST_OPERATIONS);
    const saleRows = recentSales.length
      ? await db
          .select({ saleId: saleLines.saleId, name: products.name, qty: saleLines.qty, flagged: sql<boolean>`${saleLines.belowListPrice} or ${saleLines.stockWentNegative}` })
          .from(saleLines)
          .innerJoin(products, eq(products.id, saleLines.productId))
          .where(inArray(saleLines.saleId, recentSales.map((s) => s.id)))
      : [];

    type Op = HomeSummary['operations'][number] & { enteredAt: Date };
    const ops: Op[] = [
      ...recentPurchases.map(({ cancelledAt, ...p }): Op => {
        const own = purchaseRows.filter((l) => l.purchaseId === p.id);
        return { kind: 'purchase', ...p, names: own.map((l) => l.name).sort(), pieces: own.reduce((n, l) => n + l.qty, 0), cancelled: cancelledAt !== null };
      }),
      ...recentSales.map((s): Op => {
        const own = saleRows.filter((l) => l.saleId === s.id);
        return { kind: 'sale', ...s, at: s.at.toISOString(), names: own.map((l) => l.name).sort(), pieces: own.reduce((n, l) => n + l.qty, 0), flagged: own.some((l) => l.flagged) };
      }),
    ];
    const operations = ops
      .sort((a, b) => b.enteredAt.getTime() - a.enteredAt.getTime())
      .slice(0, LAST_OPERATIONS)
      .map(({ enteredAt: _, ...op }) => op as HomeSummary['operations'][number]);

    const summary: HomeSummary = {
      stock: { pieces: stock!.pieces, value: Number(stock!.value), products: stock!.products },
      today: await salesOn(db, today),
      drawer: { ...(await drawerNumbers(db, today)), closed: await loadClose(db, today) },
      operations,
    };
    return c.json(summary);
  });

  // Employee home: the logged-in user's sales today.
  app.get('/mine', async (c) => c.json(await salesOn(db, cairoToday(), c.get('user').id)));

  return app;
}
