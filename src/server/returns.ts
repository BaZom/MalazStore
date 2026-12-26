// Block 05: returns, always from the original sale (BUILD_PLAN.md §2 "Return"; block 05 decisions 1–12).
// Find the sale by its number (the receipt's Code 128 "S-0001", or typed) or by a product's recent sales; then
// POST the pieces per sale line. In one transaction: the return, its lines (refund = qty × the price paid,
// decision 4; the cost copied from the sale line), and for resellable pieces a `return` stock movement, on_hand
// and the average cost (same formula as a purchase at the sale line's cost, decision 3). Damaged pieces get no
// movement; their cost is a separate loss (decision 5). Sale lines are locked, so two returns at once can't
// give back more than was sold. The refund comes from the drawer (counts in today's close) or from outside;
// a day already closed takes "outside" only (decisions 6–7). The device makes the id: sent twice = saved once.
// Users with "يسجّل مرتجع" may return anyone's sale (decision 11); employees never get costs.
import { Hono, type Context } from 'hono';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { dailyCloses, products, returnLines, returns, saleLines, sales, stockMovements, users } from './db/schema.ts';
import { fail, requirePermission, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { drawerNumbers } from './daily-close.ts';
import { isUniqueViolation, isUuid, isWhole, optionalText, readBody, type Tx } from './body.ts';
import type { Me } from '../shared/permissions.ts';
import { pieces } from '../shared/plural.ts';
import { cairoToday } from '../shared/purchasing.ts';
import { MAX_SALE_LINES } from '../shared/sales.ts';
import { MAX_QTY, weightedAverage } from '../shared/stock.ts';
import {
  parseSaleNumber,
  RECENT_SALES_LIMIT,
  RETURN_NOTE_MAX,
  RETURN_REASON_MAX,
  type DrawerNow,
  type RecentSale,
  type RefundFrom,
  type ReturnableLine,
  type ReturnableSale,
  type ReturnLineView,
  type ReturnSaved,
  type ReturnView,
} from '../shared/returns.ts';

type Line = { saleLineId: string; qty: number; resellable: boolean };

const saleNotFound = (c: Context) => fail(c, 404, 'not_found', 'مش لاقيين بيعة بالرقم ده. اتأكد من الرقم، ولو البيعة لسه على جهاز متبعتتش، ابعتها الأول.');
const idTaken = (c: Context) => fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح مرتجع جديد وجرّب تاني.');

/** Pieces already returned per sale line (all returns). */
async function returnedBySaleLine(db: Db | Tx, saleLineIds: string[]): Promise<Map<string, number>> {
  if (saleLineIds.length === 0) return new Map();
  const rows = await db
    .select({ saleLineId: returnLines.saleLineId, qty: sql<number>`sum(${returnLines.qty})::int` })
    .from(returnLines)
    .where(inArray(returnLines.saleLineId, saleLineIds))
    .groupBy(returnLines.saleLineId);
  return new Map(rows.map((r) => [r.saleLineId, r.qty]));
}

/** Today's drawer (decisions 6–8): closed or not, and the expected cash now. */
async function drawerNow(db: Db | Tx): Promise<DrawerNow> {
  const day = cairoToday();
  const [closed] = await db.select({ id: dailyCloses.id }).from(dailyCloses).where(eq(dailyCloses.day, day));
  const numbers = await drawerNumbers(db, day);
  return { day, closed: !!closed, cash: numbers.expected };
}

/** A sale with what is still returnable per line, or undefined. */
async function loadReturnable(db: Db, where: { id: string } | { number: number }): Promise<Omit<ReturnableSale, 'drawer'> | undefined> {
  const [s] = await db
    .select({ id: sales.id, number: sales.number, createdAt: sales.createdAt, createdByName: users.displayName, total: sales.total })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.createdBy))
    .where('id' in where ? eq(sales.id, where.id) : eq(sales.number, where.number));
  if (!s) return undefined;
  const rows = await db
    .select({
      saleLineId: saleLines.id,
      productId: saleLines.productId,
      productName: products.name,
      category: products.category,
      qty: saleLines.qty,
      unitPrice: saleLines.unitPrice,
      onHand: products.onHand,
      unitCost: saleLines.unitCost,
    })
    .from(saleLines)
    .innerJoin(products, eq(products.id, saleLines.productId))
    .where(eq(saleLines.saleId, s.id))
    .orderBy(asc(products.name));
  const returned = await returnedBySaleLine(db, rows.map((r) => r.saleLineId));
  const lines: ReturnableLine[] = rows.map((r) => {
    const back = returned.get(r.saleLineId) ?? 0;
    return { ...r, returned: back, returnable: r.qty - back };
  });
  return { ...s, createdAt: s.createdAt.toISOString(), lines };
}

/** A saved return, or undefined. Cost fields are stripped later for users who may not see costs. */
async function loadReturn(db: Db | Tx, id: string): Promise<(ReturnView & { createdBy: string }) | undefined> {
  const [r] = await db
    .select({
      id: returns.id,
      number: returns.number,
      saleId: returns.saleId,
      saleNumber: sales.number,
      reason: returns.reason,
      note: returns.note,
      total: returns.total,
      refundFrom: returns.refundFrom,
      createdAt: returns.createdAt,
      createdBy: returns.createdBy,
      createdByName: users.displayName,
    })
    .from(returns)
    .innerJoin(sales, eq(sales.id, returns.saleId))
    .innerJoin(users, eq(users.id, returns.createdBy))
    .where(eq(returns.id, id));
  if (!r) return undefined;
  const lines: ReturnLineView[] = await db
    .select({
      id: returnLines.id,
      saleLineId: returnLines.saleLineId,
      productId: saleLines.productId,
      productName: products.name,
      qty: returnLines.qty,
      resellable: returnLines.resellable,
      refund: returnLines.refund,
      onHand: products.onHand,
      unitCost: returnLines.unitCost,
    })
    .from(returnLines)
    .innerJoin(saleLines, eq(saleLines.id, returnLines.saleLineId))
    .innerJoin(products, eq(products.id, saleLines.productId))
    .where(eq(returnLines.returnId, id))
    .orderBy(asc(products.name));
  return {
    ...r,
    createdAt: r.createdAt.toISOString(),
    lines,
    damagedCost: lines.filter((l) => !l.resellable).reduce((sum, l) => sum + l.qty * l.unitCost!, 0),
  };
}

/** Reads the lines; an Arabic message when one isn't valid. */
function readLines(value: unknown): Line[] | string {
  if (!Array.isArray(value) || value.length === 0) return 'اختار قطعة واحدة على الأقل ترجع.';
  if (value.length > MAX_SALE_LINES) return 'البيانات مش مظبوطة.';
  const lines: Line[] = [];
  for (const v of value as Record<string, unknown>[]) {
    if (!v || typeof v !== 'object' || !isUuid(v.saleLineId) || typeof v.resellable !== 'boolean') return 'البيانات مش مظبوطة.';
    if (!isWhole(v.qty, 1, MAX_QTY)) return 'الكمية لازم تكون رقم صحيح من 1 وطالع.';
    if (lines.some((l) => l.saleLineId === v.saleLineId)) return 'نفس المنتج متكرر في المرتجع. خليه في سطر واحد بحالة واحدة.';
    lines.push({ saleLineId: v.saleLineId, qty: v.qty, resellable: v.resellable });
  }
  return lines;
}

/** Thrown inside the transaction to answer with an error (and roll back). */
class Refused extends Error {
  status: 400 | 409;
  code: string;
  constructor(status: 400 | 409, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function returnRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requirePermission('return'));

  const viewFor = (user: Me, r: ReturnView & { createdBy: string }): ReturnView => {
    const { createdBy: _, ...rest } = r;
    return { ...(hideCosts(user, rest) as ReturnView), lines: r.lines.map((l) => hideCosts(user, l) as ReturnLineView) };
  };

  // Find a sale by its number (?number=S-0001, as the receipt's barcode reads, or typed) or its id (?id=).
  app.get('/sale', async (c) => {
    const user = c.get('user');
    const id = c.req.query('id');
    const number = parseSaleNumber(c.req.query('number') ?? '');
    let found: Omit<ReturnableSale, 'drawer'> | undefined;
    if (id !== undefined) {
      if (!isUuid(id)) return saleNotFound(c);
      found = await loadReturnable(db, { id });
    } else {
      if (number === null) return fail(c, 400, 'invalid_number', 'اكتب رقم البيعة زي S-0001، أو امسح الباركود اللي على الإيصال.');
      found = await loadReturnable(db, { number });
    }
    if (!found) return saleNotFound(c);
    const sale: ReturnableSale = { ...found, lines: found.lines.map((l) => hideCosts(user, l) as ReturnableLine), drawer: await drawerNow(db) };
    return c.json({ sale });
  });

  // No receipt: the latest sales with this product (decision 1), newest first.
  app.get('/recent', async (c) => {
    const productId = c.req.query('product');
    if (!isUuid(productId)) return fail(c, 400, 'invalid_product', 'اختار المنتج.');
    const rows = await db
      .select({
        saleLineId: saleLines.id,
        id: sales.id,
        number: sales.number,
        createdAt: sales.createdAt,
        createdByName: users.displayName,
        qty: saleLines.qty,
        unitPrice: saleLines.unitPrice,
      })
      .from(saleLines)
      .innerJoin(sales, eq(sales.id, saleLines.saleId))
      .innerJoin(users, eq(users.id, sales.createdBy))
      .where(eq(saleLines.productId, productId))
      .orderBy(desc(sales.createdAt), desc(sales.number))
      .limit(RECENT_SALES_LIMIT);
    const returned = await returnedBySaleLine(db, rows.map((r) => r.saleLineId));
    const recent: RecentSale[] = rows.map(({ saleLineId, ...r }) => ({ ...r, createdAt: r.createdAt.toISOString(), returnable: r.qty - (returned.get(saleLineId) ?? 0) }));
    return c.json({ sales: recent });
  });

  app.post('/', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body || !isUuid(body.id) || !isUuid(body.saleId)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const id = body.id;
    const saleId = body.saleId;

    // The same return sent again: answer with the saved one (another user's id is refused).
    const saved = await loadReturn(db, id);
    if (saved) {
      if (saved.createdBy !== user.id || saved.saleId !== saleId) return idTaken(c);
      const answer: ReturnSaved = { return: viewFor(user, saved), repeated: true };
      return c.json(answer);
    }

    const lines = readLines(body.lines);
    if (typeof lines === 'string') return fail(c, 400, 'invalid_lines', lines);
    const reason = optionalText(body.reason, RETURN_REASON_MAX);
    if (reason === null) return fail(c, 400, 'reason_required', 'اكتب سبب المرتجع.');
    if (reason === 'invalid') return fail(c, 400, 'invalid_reason', `السبب لحد ${RETURN_REASON_MAX} حرف.`);
    const note = optionalText(body.note, RETURN_NOTE_MAX);
    if (note === 'invalid') return fail(c, 400, 'invalid_note', `الملاحظة لحد ${RETURN_NOTE_MAX} حرف.`);
    if (body.refundFrom !== 'drawer' && body.refundFrom !== 'outside') return fail(c, 400, 'invalid_refund_from', 'الفلوس طلعت منين؟ من الدرج ولا من برا الدرج؟');
    const refundFrom: RefundFrom = body.refundFrom;

    const [sale] = await db.select({ id: sales.id }).from(sales).where(eq(sales.id, saleId));
    if (!sale) return saleNotFound(c);

    let created: boolean;
    try {
      created = await db.transaction(async (tx) => {
        if (refundFrom === 'drawer') {
          // Same lock as the daily close: a close and a drawer refund never miss each other.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext('malaz:daily_close'))`);
          const [closed] = await tx.select({ id: dailyCloses.id }).from(dailyCloses).where(eq(dailyCloses.day, cairoToday()));
          if (closed) throw new Refused(409, 'day_closed', 'النهارده اتقفل خلاص، فالفلوس مش هتطلع من الدرج. اختار "من برا الدرج".');
        }
        // Lock this sale's lines in a fixed order: two returns of the same piece at once can't both pass the check.
        const sold = await tx
          .select({ id: saleLines.id, productId: saleLines.productId, qty: saleLines.qty, unitPrice: saleLines.unitPrice, unitCost: saleLines.unitCost, productName: products.name })
          .from(saleLines)
          .innerJoin(products, eq(products.id, saleLines.productId))
          .where(and(eq(saleLines.saleId, saleId), inArray(saleLines.id, lines.map((l) => l.saleLineId))))
          .orderBy(asc(saleLines.id))
          .for('update', { of: saleLines });
        if (sold.length !== lines.length) throw new Refused(400, 'unknown_line', 'فيه منتج مش في البيعة دي. افتح البيعة تاني.');
        const returned = await returnedBySaleLine(tx, sold.map((s) => s.id));
        for (const line of lines) {
          const s = sold.find((x) => x.id === line.saleLineId)!;
          const left = s.qty - (returned.get(s.id) ?? 0);
          if (line.qty > left) {
            throw new Refused(
              409,
              'too_many',
              left === 0
                ? `${s.productName}: كل اللي اتباع في البيعة دي رجع قبل كده.`
                : `${s.productName}: اتباع ${pieces(s.qty)} ورجع ${pieces(s.qty - left)} قبل كده. فاضل ${pieces(left)} بس ممكن ترجع.`,
            );
          }
        }

        const total = lines.reduce((sum, l) => sum + l.qty * sold.find((x) => x.id === l.saleLineId)!.unitPrice, 0);
        const [inserted] = await tx.insert(returns).values({ id, saleId, reason, note, total, refundFrom, createdBy: user.id }).onConflictDoNothing().returning({ id: returns.id });
        if (!inserted) return false; // saved a moment ago by the same request sent twice

        const backToShelf = lines.filter((l) => l.resellable);
        const locked = backToShelf.length
          ? await tx
              .select()
              .from(products)
              .where(inArray(products.id, backToShelf.map((l) => sold.find((x) => x.id === l.saleLineId)!.productId)))
              .orderBy(asc(products.id))
              .for('update')
          : [];
        for (const line of lines) {
          const s = sold.find((x) => x.id === line.saleLineId)!;
          const [rl] = await tx
            .insert(returnLines)
            .values({ returnId: id, saleLineId: s.id, qty: line.qty, resellable: line.resellable, refund: line.qty * s.unitPrice, unitCost: s.unitCost })
            .returning({ id: returnLines.id });
          if (!line.resellable) continue; // damaged: no stock back (decision 5)
          const p = locked.find((x) => x.id === s.productId)!;
          await tx.insert(stockMovements).values({ productId: p.id, type: 'return', qtyDelta: line.qty, unitCost: s.unitCost, sourceId: rl!.id, createdBy: user.id });
          await tx
            .update(products)
            .set({ onHand: p.onHand + line.qty, avgCost: weightedAverage(p.onHand, p.avgCost, line.qty, s.unitCost) })
            .where(eq(products.id, p.id));
        }
        return true;
      });
    } catch (e) {
      if (e instanceof Refused) return fail(c, e.status, e.code, e.message);
      if (isUniqueViolation(e)) return idTaken(c);
      throw e;
    }

    const ret = (await loadReturn(db, id))!;
    if (!created && (ret.createdBy !== user.id || ret.saleId !== saleId)) return idTaken(c);
    const answer: ReturnSaved = { return: viewFor(user, ret), repeated: !created };
    return c.json(answer, created ? 201 : 200);
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    const r = isUuid(id) ? await loadReturn(db, id) : undefined;
    if (!r) return fail(c, 404, 'not_found', 'المرتجع ده مش موجود.');
    return c.json({ return: viewFor(c.get('user'), r) });
  });

  return app;
}
