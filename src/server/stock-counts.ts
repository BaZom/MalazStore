// Block 05: stock counts (BUILD_PLAN.md §2 "Inventory control", operations table "Stock count confirm"; block 05
// decisions 13–18 and "Assumed"). One open draft at a time, shared on the server; the first entry starts it. Anyone
// with "يجرد" enters counted numbers for any set of products (16), seeing the system number (17); the latest entry
// per product wins (18). Each line keeps the system number when it was counted, so selling during a count doesn't
// change its difference (13). Counts need the net (not offline in v1).
// Only the owner confirms (15): in one transaction, each difference (counted − system number then) becomes an
// `adjustment` stock movement at the average cost now (source = the line) and moves products.on_hand; the average
// cost itself never changes; negative stock is fixed by the count. A reason is required for every difference.
// Products are locked in id order; the confirm is repeat-safe (a second one answers with the confirmed count) and
// carries the version the owner reviewed (a line entered meanwhile → review again). The owner may cancel an open
// count (kept, status cancelled; no stock moves). A sale made before a line was counted but received after it (an
// offline sale, decision 14) is listed on that line as a warning, and raised as an alert (alerts.ts).
import { Hono, type Context } from 'hono';
import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { products, saleLines, sales, stockCountLines, stockCounts, stockMovements, users } from './db/schema.ts';
import { fail, requireOwner, requirePermission, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { isUuid, isWhole, optionalText, readBody, type Tx } from './body.ts';
import type { Me } from '../shared/permissions.ts';
import { MAX_QTY } from '../shared/stock.ts';
import { COUNT_REASON_MAX, type CountLineView, type CountSaved, type CountView, type LateSale } from '../shared/stock-counts.ts';

/** Every count write takes this lock: entries, the confirm and the cancel never overlap. */
const lockCounts = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('malaz:stock_count'))`);

async function namesOf(db: Db | Tx, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((x): x is string => x !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** A count with its lines, or undefined. Cost fields are stripped later for users who may not see costs. */
export async function loadCount(db: Db | Tx, id: string): Promise<CountView | undefined> {
  const [c] = await db.select().from(stockCounts).where(eq(stockCounts.id, id));
  if (!c) return undefined;
  const rows = await db
    .select({
      id: stockCountLines.id,
      productId: stockCountLines.productId,
      productName: products.name,
      category: products.category,
      recordedQty: stockCountLines.recordedQty,
      actualQty: stockCountLines.actualQty,
      reason: stockCountLines.reason,
      enteredBy: stockCountLines.enteredBy,
      enteredAt: stockCountLines.enteredAt,
      onHand: products.onHand,
      avgCost: products.avgCost,
      movedCost: stockMovements.unitCost,
    })
    .from(stockCountLines)
    .innerJoin(products, eq(products.id, stockCountLines.productId))
    .leftJoin(stockMovements, and(eq(stockMovements.sourceId, stockCountLines.id), eq(stockMovements.type, 'adjustment')))
    .where(eq(stockCountLines.countId, id))
    .orderBy(asc(products.name));

  // Decision 14: sales of a counted product made before its line was entered but received after it.
  const late = rows.length
    ? await db
        .select({
          lineId: stockCountLines.id,
          saleId: sales.id,
          saleNumber: sales.number,
          qty: saleLines.qty,
          soldAt: sales.createdAt,
          receivedAt: sales.receivedAt,
        })
        .from(stockCountLines)
        .innerJoin(saleLines, eq(saleLines.productId, stockCountLines.productId))
        .innerJoin(sales, eq(sales.id, saleLines.saleId))
        .where(and(eq(stockCountLines.countId, id), lt(sales.createdAt, stockCountLines.enteredAt), gt(sales.receivedAt, stockCountLines.enteredAt)))
        .orderBy(asc(sales.createdAt))
    : [];

  const names = await namesOf(db, [c.createdBy, c.confirmedBy, c.cancelledBy, ...rows.map((r) => r.enteredBy)]);
  const lines: CountLineView[] = rows.map((r) => {
    const difference = r.actualQty - r.recordedQty;
    // Confirmed: the cost the adjustment was written at; open (or no difference): the average cost now.
    const unitCost = r.movedCost ?? r.avgCost;
    const lateSales: LateSale[] = late
      .filter((l) => l.lineId === r.id)
      .map((l) => ({ saleId: l.saleId, saleNumber: l.saleNumber, qty: l.qty, soldAt: l.soldAt.toISOString(), receivedAt: l.receivedAt.toISOString() }));
    return {
      id: r.id,
      productId: r.productId,
      productName: r.productName,
      category: r.category,
      recordedQty: r.recordedQty,
      actualQty: r.actualQty,
      difference,
      reason: r.reason,
      enteredByName: names.get(r.enteredBy) ?? '',
      enteredAt: r.enteredAt.toISOString(),
      onHand: r.onHand,
      lateSales,
      unitCost,
      costValue: difference * unitCost,
    };
  });
  return {
    id: c.id,
    number: c.number,
    status: c.status,
    version: c.version,
    createdByName: names.get(c.createdBy) ?? '',
    createdAt: c.createdAt.toISOString(),
    confirmedByName: c.confirmedBy ? (names.get(c.confirmedBy) ?? '') : null,
    confirmedAt: c.confirmedAt?.toISOString() ?? null,
    cancelledByName: c.cancelledBy ? (names.get(c.cancelledBy) ?? '') : null,
    cancelledAt: c.cancelledAt?.toISOString() ?? null,
    lines,
    costValue: lines.reduce((sum, l) => sum + l.costValue!, 0),
  };
}

async function openCountId(db: Db | Tx): Promise<string | null> {
  const [c] = await db.select({ id: stockCounts.id }).from(stockCounts).where(eq(stockCounts.status, 'draft'));
  return c?.id ?? null;
}

/** Thrown inside a transaction to answer with an error (and roll back). */
class Refused extends Error {
  status: 400 | 404 | 409;
  code: string;
  constructor(status: 400 | 404 | 409, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = (c: Context) => fail(c, 404, 'not_found', 'الجرد ده مش موجود.');

export function stockCountRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requirePermission('stockCount'));

  const viewFor = (user: Me, count: CountView): CountView => ({
    ...(hideCosts(user, count) as CountView),
    lines: count.lines.map((l) => hideCosts(user, l) as CountLineView),
  });

  // The open count (or null), for the count page and the review page.
  app.get('/open', async (c) => {
    const id = await openCountId(db);
    const count = id ? await loadCount(db, id) : undefined;
    return c.json({ count: count ? viewFor(c.get('user'), count) : null });
  });

  // Enter a counted number (and its reason) for one product; the first entry starts the count. Sending only a
  // reason changes the reason and keeps the number and its system number (a reason picked later must not move the
  // difference, decision 13). A new number takes the system number now and the latest entry wins (decision 18).
  app.put('/open/lines', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body || !isUuid(body.productId)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const productId = body.productId;
    const hasQty = body.actualQty !== undefined;
    if (hasQty && !isWhole(body.actualQty, 0, MAX_QTY)) return fail(c, 400, 'invalid_qty', 'اكتب العدد الفعلي (صفر أو أكتر).');
    const actualQty = hasQty ? (body.actualQty as number) : null;
    const reason = optionalText(body.reason, COUNT_REASON_MAX);
    if (reason === 'invalid') return fail(c, 400, 'invalid_reason', `السبب لحد ${COUNT_REASON_MAX} حرف.`);

    let countId: string;
    try {
      countId = await db.transaction(async (tx) => {
        await lockCounts(tx);
        // Share-lock the product: a sale being saved finishes first, so the system number includes it.
        const [p] = await tx.select({ id: products.id, onHand: products.onHand }).from(products).where(eq(products.id, productId)).for('share');
        if (!p) throw new Refused(400, 'unknown_product', 'المنتج ده مش موجود. حدّث الصفحة وجرّب تاني.');
        let id = await openCountId(tx);
        const [line] = id ? await tx.select().from(stockCountLines).where(and(eq(stockCountLines.countId, id), eq(stockCountLines.productId, productId))) : [];
        if (actualQty === null) {
          if (!line) throw new Refused(400, 'not_counted', 'اكتب العدد الفعلي الأول.');
          await tx.update(stockCountLines).set({ reason }).where(eq(stockCountLines.id, line.id));
        } else {
          if (!id) {
            const [created] = await tx.insert(stockCounts).values({ createdBy: user.id }).returning({ id: stockCounts.id });
            id = created!.id;
          }
          const entry = { recordedQty: p.onHand, actualQty, reason, enteredBy: user.id, enteredAt: sql`clock_timestamp()` };
          if (line) await tx.update(stockCountLines).set(entry).where(eq(stockCountLines.id, line.id));
          else await tx.insert(stockCountLines).values({ countId: id, productId, ...entry });
        }
        await tx.update(stockCounts).set({ version: sql`${stockCounts.version} + 1` }).where(eq(stockCounts.id, id!));
        return id!;
      });
    } catch (e) {
      if (e instanceof Refused) return fail(c, e.status, e.code, e.message);
      throw e;
    }
    return c.json({ count: viewFor(user, (await loadCount(db, countId))!) });
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const count = isUuid(id) ? await loadCount(db, id) : undefined;
    if (!count) return notFound(c);
    return c.json({ count: viewFor(c.get('user'), count) });
  });

  // Owner only (decision 15): write the differences into the stock.
  app.post('/:id/confirm', requireOwner, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) return notFound(c);
    const body = await readBody(c);
    const version = body?.version;
    if (version !== undefined && !isWhole(version, 0, Number.MAX_SAFE_INTEGER)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');

    let repeated: boolean;
    try {
      repeated = await db.transaction(async (tx) => {
        await lockCounts(tx);
        const [count] = await tx.select().from(stockCounts).where(eq(stockCounts.id, id)).for('update');
        if (!count) throw new Refused(404, 'not_found', 'الجرد ده مش موجود.');
        if (count.status === 'confirmed') return true; // confirmed a moment ago (double tap, retry)
        if (count.status === 'cancelled') throw new Refused(409, 'cancelled', 'الجرد ده اتلغى. ابدأ جرد جديد.');
        if (version !== undefined && version !== count.version) throw new Refused(409, 'changed', 'فيه حد عدّ حاجة تانية دلوقتي. راجع الجرد تاني قبل ما تأكد.');

        const lines = await tx
          .select({ id: stockCountLines.id, productId: stockCountLines.productId, name: products.name, recordedQty: stockCountLines.recordedQty, actualQty: stockCountLines.actualQty, reason: stockCountLines.reason })
          .from(stockCountLines)
          .innerJoin(products, eq(products.id, stockCountLines.productId))
          .where(eq(stockCountLines.countId, id));
        if (lines.length === 0) throw new Refused(400, 'empty', 'لسه محدش عدّ أي منتج.');
        const differ = lines.filter((l) => l.actualQty !== l.recordedQty);
        const noReason = differ.filter((l) => !l.reason);
        if (noReason.length > 0) throw new Refused(400, 'reason_required', `اكتب سبب الفرق: ${noReason.map((l) => l.name).join('، ')}.`);

        const locked = differ.length
          ? await tx.select().from(products).where(inArray(products.id, differ.map((l) => l.productId))).orderBy(asc(products.id)).for('update')
          : [];
        for (const line of differ) {
          const p = locked.find((x) => x.id === line.productId)!;
          const delta = line.actualQty - line.recordedQty;
          await tx.insert(stockMovements).values({ productId: p.id, type: 'adjustment', qtyDelta: delta, unitCost: p.avgCost, sourceId: line.id, createdBy: user.id });
          await tx.update(products).set({ onHand: p.onHand + delta }).where(eq(products.id, p.id)); // the average cost stays
        }
        await tx.update(stockCounts).set({ status: 'confirmed', confirmedBy: user.id, confirmedAt: sql`now()` }).where(eq(stockCounts.id, id));
        return false;
      });
    } catch (e) {
      if (e instanceof Refused) return fail(c, e.status, e.code, e.message);
      throw e;
    }
    const answer: CountSaved = { count: viewFor(user, (await loadCount(db, id))!), repeated };
    return c.json(answer, repeated ? 200 : 201);
  });

  // Owner only ("Assumed"): an open count is cancelled, kept with its lines; no stock moves.
  app.post('/:id/cancel', requireOwner, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) return notFound(c);
    let repeated: boolean;
    try {
      repeated = await db.transaction(async (tx) => {
        await lockCounts(tx);
        const [count] = await tx.select().from(stockCounts).where(eq(stockCounts.id, id)).for('update');
        if (!count) throw new Refused(404, 'not_found', 'الجرد ده مش موجود.');
        if (count.status === 'cancelled') return true;
        if (count.status === 'confirmed') throw new Refused(409, 'confirmed', 'الجرد ده اتأكد خلاص ومينفعش يتلغى. لو فيه غلطة، اعمل جرد جديد.');
        await tx.update(stockCounts).set({ status: 'cancelled', cancelledBy: user.id, cancelledAt: sql`now()` }).where(eq(stockCounts.id, id));
        return false;
      });
    } catch (e) {
      if (e instanceof Refused) return fail(c, e.status, e.code, e.message);
      throw e;
    }
    const answer: CountSaved = { count: viewFor(user, (await loadCount(db, id))!), repeated };
    return c.json(answer);
  });

  return app;
}
