// Block 05: owner alerts (BUILD_PLAN.md §2 "Owner alerts"; block 05 decisions 20–21; mockups/alerts.html). Owner only.
// Alerts are read from the data itself, so nothing is written when a sale is flagged: every sale line below the
// selling price (owner 2026-12-24), a sale that took the stock below 0, a product sold with cost 0 (never bought),
// an offline sale that arrived after its day was closed, a daily close with a difference, a confirmed count line with
// a difference, damaged pieces in a return, and a sale made before a product was counted but received after it
// (decision 14). `alert_reviews` only remembers which ones the owner has seen ("تمام، شفته" / "شفت الكل"); seen ones
// move to the archive. A returned flagged sale keeps its alert (the sale line is still there).
import { Hono } from 'hono';
import { and, eq, gt, lt, ne, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { alertReviews, dailyCloses, products, returnLines, returns, saleLines, sales, stockCountLines, stockCounts, stockMovements, users } from './db/schema.ts';
import { fail, requireOwner, type AppEnv } from './auth.ts';
import { isUuid, isWhole, readBody } from './body.ts';
import { ALERTS_PAGE, isAlertKind, MAX_SEEN_AT_ONCE, type Alert, type AlertKind, type AlertList, type AlertSummary } from '../shared/alerts.ts';

const seenOf = (kind: AlertKind, sourceId: Parameters<typeof eq>[0]) => and(eq(alertReviews.kind, kind), eq(alertReviews.sourceId, sourceId));
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const base = { saleId: null, saleNumber: null, productId: null, productName: null, byName: null, amount: null, qty: null } as const;

/** Every alert, seen or not, newest first. A small shop: read whole, filtered and paged in memory. */
export async function allAlerts(db: Db): Promise<Alert[]> {
  const saleLine = {
    sourceId: saleLines.id,
    at: sales.createdAt,
    byName: users.displayName,
    productId: products.id,
    productName: products.name,
    saleId: sales.id,
    saleNumber: sales.number,
    qty: saleLines.qty,
    unitPrice: saleLines.unitPrice,
    listPrice: saleLines.listPrice,
    onHandBefore: saleLines.onHandBefore,
    onHandNow: products.onHand,
    seenAt: alertReviews.reviewedAt,
  };
  const flagged = (kind: AlertKind, where: ReturnType<typeof eq>) =>
    db
      .select(saleLine)
      .from(saleLines)
      .innerJoin(sales, eq(sales.id, saleLines.saleId))
      .innerJoin(users, eq(users.id, sales.createdBy))
      .innerJoin(products, eq(products.id, saleLines.productId))
      .leftJoin(alertReviews, seenOf(kind, saleLines.id))
      .where(where);

  type FlaggedRow = Awaited<ReturnType<typeof flagged>>[number];
  const lineAlert = (kind: AlertKind, r: FlaggedRow, extra: Partial<Alert>): Alert => ({
    ...base,
    kind,
    sourceId: r.sourceId,
    at: r.at.toISOString(),
    byName: r.byName,
    productId: r.productId,
    productName: r.productName,
    saleId: r.saleId,
    saleNumber: r.saleNumber,
    qty: r.qty,
    seenAt: iso(r.seenAt),
    ...extra,
  });
  const [below, negative, neverBought] = await Promise.all([
    flagged('below_price', eq(saleLines.belowListPrice, true)),
    flagged('negative_stock', eq(saleLines.stockWentNegative, true)),
    flagged('never_bought', eq(saleLines.unitCost, 0)),
  ]);

  // Sales that arrived after their Cairo day was closed.
  const lateAfterClose = await db
    .select({
      sourceId: sales.id,
      at: sales.createdAt,
      receivedAt: sales.receivedAt,
      byName: users.displayName,
      saleNumber: sales.number,
      total: sales.total,
      day: dailyCloses.day,
      seenAt: alertReviews.reviewedAt,
    })
    .from(sales)
    .innerJoin(dailyCloses, sql`${dailyCloses.day} = (${sales.createdAt} at time zone 'Africa/Cairo')::date`)
    .innerJoin(users, eq(users.id, sales.createdBy))
    .leftJoin(alertReviews, seenOf('late_after_close', sales.id))
    .where(gt(sales.receivedAt, dailyCloses.closedAt));

  const closeDiff = await db
    .select({
      sourceId: dailyCloses.id,
      at: dailyCloses.closedAt,
      byName: users.displayName,
      day: dailyCloses.day,
      expected: dailyCloses.expected,
      counted: dailyCloses.counted,
      reason: dailyCloses.reason,
      seenAt: alertReviews.reviewedAt,
    })
    .from(dailyCloses)
    .innerJoin(users, eq(users.id, dailyCloses.closedBy))
    .leftJoin(alertReviews, seenOf('close_difference', dailyCloses.id))
    .where(ne(dailyCloses.counted, dailyCloses.expected));

  const countDiff = await db
    .select({
      sourceId: stockCountLines.id,
      at: stockCounts.confirmedAt,
      byName: users.displayName,
      productId: products.id,
      productName: products.name,
      countId: stockCounts.id,
      countNumber: stockCounts.number,
      recorded: stockCountLines.recordedQty,
      actual: stockCountLines.actualQty,
      reason: stockCountLines.reason,
      unitCost: stockMovements.unitCost,
      seenAt: alertReviews.reviewedAt,
    })
    .from(stockCountLines)
    .innerJoin(stockCounts, eq(stockCounts.id, stockCountLines.countId))
    .innerJoin(products, eq(products.id, stockCountLines.productId))
    .innerJoin(users, eq(users.id, stockCountLines.enteredBy))
    .leftJoin(stockMovements, and(eq(stockMovements.sourceId, stockCountLines.id), eq(stockMovements.type, 'adjustment')))
    .leftJoin(alertReviews, seenOf('count_difference', stockCountLines.id))
    .where(and(eq(stockCounts.status, 'confirmed'), ne(stockCountLines.actualQty, stockCountLines.recordedQty)));

  const damaged = await db
    .select({
      sourceId: returnLines.id,
      at: returns.createdAt,
      byName: users.displayName,
      productId: products.id,
      productName: products.name,
      saleId: sales.id,
      saleNumber: sales.number,
      returnId: returns.id,
      returnNumber: returns.number,
      qty: returnLines.qty,
      refund: returnLines.refund,
      unitCost: returnLines.unitCost,
      reason: returns.reason,
      seenAt: alertReviews.reviewedAt,
    })
    .from(returnLines)
    .innerJoin(returns, eq(returns.id, returnLines.returnId))
    .innerJoin(sales, eq(sales.id, returns.saleId))
    .innerJoin(saleLines, eq(saleLines.id, returnLines.saleLineId))
    .innerJoin(products, eq(products.id, saleLines.productId))
    .innerJoin(users, eq(users.id, returns.createdBy))
    .leftJoin(alertReviews, seenOf('damaged_return', returnLines.id))
    .where(eq(returnLines.resellable, false));

  // Decision 14: made before the product was counted (open or confirmed count), received after.
  const lateAfterCount = await db
    .select({
      sourceId: saleLines.id,
      at: sales.receivedAt,
      soldAt: sales.createdAt,
      byName: users.displayName,
      productId: products.id,
      productName: products.name,
      saleId: sales.id,
      saleNumber: sales.number,
      qty: saleLines.qty,
      countId: stockCounts.id,
      countNumber: stockCounts.number,
      seenAt: alertReviews.reviewedAt,
    })
    .from(saleLines)
    .innerJoin(sales, eq(sales.id, saleLines.saleId))
    .innerJoin(stockCountLines, eq(stockCountLines.productId, saleLines.productId))
    .innerJoin(stockCounts, eq(stockCounts.id, stockCountLines.countId))
    .innerJoin(products, eq(products.id, saleLines.productId))
    .innerJoin(users, eq(users.id, sales.createdBy))
    .leftJoin(alertReviews, seenOf('late_after_count', saleLines.id))
    .where(and(ne(stockCounts.status, 'cancelled'), lt(sales.createdAt, stockCountLines.enteredAt), gt(sales.receivedAt, stockCountLines.enteredAt)));

  const list: Alert[] = [
    ...below.map((r) => lineAlert('below_price', r, { amount: (r.listPrice - r.unitPrice) * r.qty, unitPrice: r.unitPrice, listPrice: r.listPrice })),
    ...negative.map((r) => lineAlert('negative_stock', r, { onHandBefore: r.onHandBefore, onHandNow: r.onHandNow })),
    ...neverBought.map((r) => lineAlert('never_bought', r, { amount: r.unitPrice * r.qty, unitPrice: r.unitPrice })),
    ...lateAfterClose.map((r): Alert => ({
      ...base,
      kind: 'late_after_close',
      sourceId: r.sourceId,
      at: r.at.toISOString(),
      receivedAt: r.receivedAt.toISOString(),
      byName: r.byName,
      saleId: r.sourceId,
      saleNumber: r.saleNumber,
      amount: r.total,
      day: r.day,
      seenAt: iso(r.seenAt),
    })),
    ...closeDiff.map((r): Alert => ({ ...base, ...r, kind: 'close_difference', at: r.at.toISOString(), amount: r.counted - r.expected, seenAt: iso(r.seenAt) })),
    ...countDiff.map(({ unitCost, ...r }): Alert => ({
      ...base,
      ...r,
      kind: 'count_difference',
      at: r.at!.toISOString(),
      qty: r.actual - r.recorded,
      amount: (r.actual - r.recorded) * (unitCost ?? 0),
      seenAt: iso(r.seenAt),
    })),
    ...damaged.map(({ unitCost, ...r }): Alert => ({ ...r, kind: 'damaged_return', at: r.at.toISOString(), amount: r.qty * unitCost, seenAt: iso(r.seenAt) })),
    ...dedupe(lateAfterCount).map((r): Alert => ({ ...r, kind: 'late_after_count', at: r.at.toISOString(), soldAt: r.soldAt.toISOString(), receivedAt: r.at.toISOString(), amount: null, seenAt: iso(r.seenAt) })),
  ];
  return list.sort((a, b) => b.at.localeCompare(a.at) || a.kind.localeCompare(b.kind));
}

/** A sale line counted in more than one count gets one alert (the latest count). */
function dedupe<T extends { sourceId: string; countNumber: number }>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) if (!best.has(r.sourceId) || best.get(r.sourceId)!.countNumber < r.countNumber) best.set(r.sourceId, r);
  return [...best.values()];
}

/** Owner home: how many are unseen and the newest three. */
export async function alertSummary(db: Db): Promise<AlertSummary> {
  const unseen = (await allAlerts(db)).filter((a) => a.seenAt === null);
  return { unseen: unseen.length, top: unseen.slice(0, 3) };
}

export function alertRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requireOwner);

  // ?tab=new (default) | seen, ?kind=<AlertKind>, ?page=0…
  app.get('/', async (c) => {
    const tab = c.req.query('tab') === 'seen' ? 'seen' : 'new';
    const kind = c.req.query('kind');
    if (kind !== undefined && !isAlertKind(kind)) return fail(c, 400, 'invalid_kind', 'نوع التنبيه مش مظبوط.');
    const page = Number(c.req.query('page') ?? 0);
    if (!isWhole(page, 0, 100_000)) return fail(c, 400, 'invalid_page', 'الصفحة مش مظبوطة.');

    const all = await allAlerts(db);
    const unseen = all.filter((a) => a.seenAt === null);
    const seen = all.filter((a) => a.seenAt !== null).sort((a, b) => b.seenAt!.localeCompare(a.seenAt!));
    const inTab = tab === 'new' ? unseen : seen;
    const counts: AlertList['counts'] = {};
    for (const a of inTab) counts[a.kind] = (counts[a.kind] ?? 0) + 1;
    const shown = kind ? inTab.filter((a) => a.kind === kind) : inTab;
    const list: AlertList = {
      alerts: shown.slice(page * ALERTS_PAGE, (page + 1) * ALERTS_PAGE),
      total: shown.length,
      counts,
      unseen: unseen.length,
      seen: seen.length,
    };
    return c.json(list);
  });

  // "تمام، شفته" (one) or "شفت الكل" (every alert the page shows): {items: [{kind, sourceId}]}. Marking twice is harmless.
  app.post('/seen', async (c) => {
    const body = await readBody(c);
    const items = body?.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_SEEN_AT_ONCE) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const rows: { kind: AlertKind; sourceId: string }[] = [];
    for (const item of items as Record<string, unknown>[]) {
      if (!item || !isAlertKind(item.kind) || !isUuid(item.sourceId)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
      rows.push({ kind: item.kind, sourceId: item.sourceId });
    }
    const user = c.get('user');
    await db
      .insert(alertReviews)
      .values(rows.map((r) => ({ ...r, reviewedBy: user.id })))
      .onConflictDoNothing();
    return c.json({ ok: true });
  });

  return app;
}

