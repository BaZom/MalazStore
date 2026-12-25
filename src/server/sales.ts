// Block 04: sales (BUILD_PLAN.md §2 "Sales are never blocked", "Offline and sync"). The device makes the
// sale id, the line ids and the sale time, so a sale sent twice (double tap, retry, block 04b's queue) is
// saved once. In one transaction: the sale, its lines with the server's cost snapshot (products.avg_cost;
// 0 when never bought, decision 14), the selling price in force at the sale time (owner adjustments
// 2026-12-23: no minimum price) and flags (sold below that price; stock going below 0),
// a negative `sale` stock movement per line, and products.on_hand. A sale never blocks, never changes a
// price and never touches price_history. Employees open only their own sales and never see costs.
// Block 04b: the owner may send a sale kept on a device under its seller's name (`soldBy`, decisions 24 and 04b-2):
// a deactivated employee's unsent sales, or a refused one sent again. Employees can't (403).
import { Hono, type Context } from 'hono';
import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, products, saleLines, sales, stockMovements, users } from './db/schema.ts';
import { fail, requirePermission, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { isPiasters, isUniqueViolation, isUuid, isWhole, readBody, type Tx } from './body.ts';
import type { Me } from '../shared/permissions.ts';
import { formatMoney } from '../shared/money.ts';
import { MAX_PIASTERS } from '../shared/products.ts';
import { MAX_QTY } from '../shared/stock.ts';
import { FUTURE_SLACK_MS, MAX_SALE_LINES, type SaleLineView, type SaleSaved, type SaleView } from '../shared/sales.ts';

type Line = { id: string; productId: string; qty: number; unitPrice: number };

const notFound = (c: Context) => fail(c, 404, 'not_found', 'البيعة دي مش موجودة.');
const idTaken = (c: Context) => fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح بيعة جديدة وجرّب تاني.');

/** The sale as saved, or undefined. Cost fields are stripped later for users who may not see costs. */
async function loadSale(db: Db | Tx, id: string): Promise<(SaleView & { createdBy: string }) | undefined> {
  const [s] = await db
    .select({
      id: sales.id,
      number: sales.number,
      total: sales.total,
      cashReceived: sales.cashReceived,
      createdAt: sales.createdAt,
      receivedAt: sales.receivedAt,
      createdBy: sales.createdBy,
      createdByName: users.displayName,
    })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.createdBy))
    .where(eq(sales.id, id));
  if (!s) return undefined;

  const lines: SaleLineView[] = await db
    .select({
      id: saleLines.id,
      productId: saleLines.productId,
      productName: products.name,
      altName: products.altName,
      category: products.category,
      qty: saleLines.qty,
      unitPrice: saleLines.unitPrice,
      listPrice: saleLines.listPrice,
      onHand: products.onHand,
      belowListPrice: saleLines.belowListPrice,
      stockWentNegative: saleLines.stockWentNegative,
      unitCost: saleLines.unitCost,
    })
    .from(saleLines)
    .innerJoin(products, eq(products.id, saleLines.productId))
    .where(eq(saleLines.saleId, id))
    .orderBy(asc(products.name));

  return {
    ...s,
    createdAt: s.createdAt.toISOString(),
    receivedAt: s.receivedAt.toISOString(),
    lines,
    costTotal: lines.reduce((sum, l) => sum + l.qty * l.unitCost!, 0),
  };
}

/** Reads the lines; an Arabic message when one isn't valid. */
function readLines(value: unknown): Line[] | string {
  if (!Array.isArray(value) || value.length === 0) return 'ضيف منتج واحد على الأقل.';
  if (value.length > MAX_SALE_LINES) return `البيعة الواحدة لحد ${MAX_SALE_LINES} منتج.`;
  const lines: Line[] = [];
  for (const v of value as Record<string, unknown>[]) {
    if (!v || typeof v !== 'object' || !isUuid(v.id) || !isUuid(v.productId)) return 'البيانات مش مظبوطة.';
    if (!isWhole(v.qty, 1, MAX_QTY)) return 'الكمية لازم تكون رقم صحيح من 1 وطالع.';
    if (!isPiasters(v.unitPrice)) return 'اكتب سعر القطعة (صفر أو أكتر).';
    if (lines.some((l) => l.productId === v.productId)) return 'نفس المنتج متكرر في البيعة. خليه في سطر واحد.';
    if (lines.some((l) => l.id === v.id)) return 'البيانات مش مظبوطة.';
    lines.push({ id: v.id, productId: v.productId, qty: v.qty, unitPrice: v.unitPrice });
  }
  return lines;
}

/** Decision 9: the device's sale time, unless it is more than 10 minutes ahead of the server (then now). */
function saleTime(value: unknown, now = new Date()): Date | null {
  if (typeof value !== 'string') return null;
  const t = new Date(value);
  if (Number.isNaN(t.getTime())) return null;
  return t.getTime() - now.getTime() > FUTURE_SLACK_MS ? now : t;
}

/**
 * The selling price in force at the sale time: the latest price_history sell row at or before it, else the
 * product's price now (owner adjustments 2026-12-23, item 15). An offline sale sent later still compares
 * with the price of its own time.
 */
async function priceAt(tx: Tx, product: { id: string; defaultPrice: number }, at: Date): Promise<number> {
  const [row] = await tx
    .select({ price: priceHistory.price })
    .from(priceHistory)
    .where(and(eq(priceHistory.productId, product.id), eq(priceHistory.kind, 'sell'), lte(priceHistory.createdAt, at)))
    .orderBy(desc(priceHistory.createdAt))
    .limit(1);
  return row?.price ?? product.defaultPrice;
}

export function saleRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requirePermission('sell'));

  const viewFor = (user: Me, s: SaleView & { createdBy: string }): SaleView => {
    const { createdBy: _, ...rest } = s;
    return { ...(hideCosts(user, rest) as SaleView), lines: s.lines.map((l) => hideCosts(user, l) as SaleLineView) };
  };
  const mayView = (user: Me, s: { createdBy: string }) => user.role === 'owner' || s.createdBy === user.id;
  const stockOf = (s: SaleView) => s.lines.map((l) => ({ id: l.productId, onHand: l.onHand }));

  app.post('/', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body || !isUuid(body.id)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const id = body.id;

    // The seller: the logged-in user, or (owner only) the user named in soldBy, active or not.
    let seller = user.id;
    if (body.soldBy !== undefined) {
      if (user.role !== 'owner') return fail(c, 403, 'forbidden', 'صاحب المحل بس اللي يبعت بيعة باسم حد تاني.');
      if (!isUuid(body.soldBy)) return fail(c, 400, 'unknown_seller', 'البائع ده مش موجود.');
      const [found] = await db.select({ id: users.id }).from(users).where(eq(users.id, body.soldBy));
      if (!found) return fail(c, 400, 'unknown_seller', 'البائع ده مش موجود.');
      seller = found.id;
    }

    // The same sale sent again: answer with the saved one (another seller's id is refused).
    const saved = await loadSale(db, id);
    if (saved) {
      if (saved.createdBy !== seller) return idTaken(c);
      const answer: SaleSaved = { sale: viewFor(user, saved), products: stockOf(saved), repeated: true };
      return c.json(answer);
    }

    const createdAt = saleTime(body.createdAt);
    if (!createdAt) return fail(c, 400, 'invalid_time', 'وقت البيعة مش مظبوط.');
    if (!isPiasters(body.cashReceived)) return fail(c, 400, 'invalid_cash', 'اكتب استلمت كام من الزبون.');
    const cashReceived = body.cashReceived;
    const lines = readLines(body.lines);
    if (typeof lines === 'string') return fail(c, 400, 'invalid_lines', lines);
    const total = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
    if (total > MAX_PIASTERS) return fail(c, 400, 'invalid_lines', 'إجمالي البيعة كبير قوي. قسّمها على أكتر من بيعة.');
    // Decision 6: no credit; lower the price instead.
    if (cashReceived < total) return fail(c, 400, 'cash_short', `المبلغ ناقص ${formatMoney(total - cashReceived)}. الإجمالي ${formatMoney(total)}.`);
    const found = await db.select({ id: products.id }).from(products).where(inArray(products.id, lines.map((l) => l.productId)));
    if (found.length !== lines.length) return fail(c, 400, 'unknown_product', 'فيه منتج مش موجود. حدّث الصفحة وجرّب تاني.');

    let created: boolean;
    try {
      created = await db.transaction(async (tx) => {
        const [inserted] = await tx.insert(sales).values({ id, total, cashReceived, createdBy: seller, createdAt }).onConflictDoNothing().returning({ id: sales.id });
        if (!inserted) return false; // saved a moment ago by the same request sent twice
        // Lock the products in a fixed order: two sales of the same product never lose an update (stock may go below 0).
        const locked = await tx.select().from(products).where(inArray(products.id, lines.map((l) => l.productId))).orderBy(asc(products.id)).for('update');
        for (const line of lines) {
          const p = locked.find((x) => x.id === line.productId)!;
          const listPrice = await priceAt(tx, p, createdAt);
          await tx.insert(saleLines).values({
            id: line.id,
            saleId: id,
            productId: p.id,
            qty: line.qty,
            unitPrice: line.unitPrice,
            unitCost: p.avgCost,
            listPrice,
            onHandBefore: p.onHand,
            belowListPrice: line.unitPrice < listPrice,
            stockWentNegative: p.onHand - line.qty < 0,
          });
          await tx.insert(stockMovements).values({ productId: p.id, type: 'sale', qtyDelta: -line.qty, unitCost: p.avgCost, sourceId: line.id, createdBy: seller });
          await tx.update(products).set({ onHand: p.onHand - line.qty }).where(eq(products.id, p.id));
        }
        return true;
      });
    } catch (e) {
      if (isUniqueViolation(e)) return idTaken(c); // a line id that another sale already used
      throw e;
    }

    const sale = (await loadSale(db, id))!;
    if (!created && sale.createdBy !== seller) return idTaken(c);
    const answer: SaleSaved = { sale: viewFor(user, sale), products: stockOf(sale), repeated: !created };
    return c.json(answer, created ? 201 : 200);
  });

  app.get('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const s = isUuid(id) ? await loadSale(db, id) : undefined;
    if (!s || !mayView(user, s)) return notFound(c);
    return c.json({ sale: viewFor(user, s) });
  });

  return app;
}
