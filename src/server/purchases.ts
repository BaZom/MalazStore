// Block 03: purchases. One supplier per purchase, several lines, the real unit cost, and the day it was
// bought: today, or a past day for stock already on the shelf (owner review 2026-12-23: past-dated purchases
// replace the opening stock; they may have no supplier ("مش فاكر") and are always paid from outside the
// drawer). Average cost and cost history follow the order purchases are entered. In one transaction:
// the purchase, its lines, a stock movement per line, a cost price_history row when the cost differs from
// the product's last cost, and the products cache (on_hand, weighted average, last cost, last supplier).
// A saved purchase is never edited; the owner may cancel it while none of its products moved since.
// Owner adjustments 2026-12-23: the owner may pay part now (the rest is owed to the supplier, optionally by a
// due day; employees' purchases are fully paid), and may set a new selling price on a line (a price_history
// sell row, put back by a cancel). What was paid stays paid when a purchase is cancelled (credit with the supplier).
import { Hono, type Context } from 'hono';
import { and, asc, eq, gte, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from './db/client.ts';
import { priceHistory, products, purchaseLines, purchases, stockMovements, suppliers, users } from './db/schema.ts';
import { fail, requireOwner, requirePermission, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { isPiasters, isUuid, isWhole, readBody, type Tx } from './body.ts';
import type { Me } from '../shared/permissions.ts';
import { formatMoney } from '../shared/money.ts';
import { MAX_PIASTERS, priceProblem } from '../shared/products.ts';
import { MAX_QTY, purchaseNumber, weightedAverage } from '../shared/stock.ts';
import { cairoToday, isDayText, type PaidFrom, type PurchaseLineView, type PurchaseView } from '../shared/purchasing.ts';

const MAX_LINES = 200;

const notFound = (c: Context) => fail(c, 404, 'not_found', 'الشراء ده مش موجود.');
const cancelReason = (number: number) => `إلغاء شراء ${purchaseNumber(number)}`;
const newPriceReason = (number: number) => `التكلفة اتغيرت في الشراء ${purchaseNumber(number)}`;

/** newPrice: a new selling price set on the line (owner only). */
type Line = { productId: string; qty: number; unitCost: number; newPrice?: number };

const creators = alias(users, 'creators');
const cancellers = alias(users, 'cancellers');
const beforeSuppliers = alias(suppliers, 'before_suppliers');

/** The purchase as saved, or undefined. Cost fields are stripped later for users who may not see costs. */
async function loadPurchase(db: Db | Tx, id: string): Promise<(PurchaseView & { createdBy: string }) | undefined> {
  const [p] = await db
    .select({
      id: purchases.id,
      number: purchases.number,
      supplierId: purchases.supplierId,
      supplierName: suppliers.name,
      purchasedOn: purchases.purchasedOn,
      paidFrom: purchases.paidFrom,
      total: purchases.total,
      paidNow: purchases.paidNow,
      dueOn: purchases.dueOn,
      createdAt: purchases.createdAt,
      createdBy: purchases.createdBy,
      createdByName: creators.displayName,
      cancelledAt: purchases.cancelledAt,
      cancelledByName: cancellers.displayName,
    })
    .from(purchases)
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .innerJoin(creators, eq(creators.id, purchases.createdBy))
    .leftJoin(cancellers, eq(cancellers.id, purchases.cancelledBy))
    .where(eq(purchases.id, id));
  if (!p) return undefined;

  const rows = await db
    .select({
      id: purchaseLines.id,
      productId: purchaseLines.productId,
      productName: products.name,
      altName: products.altName,
      qty: purchaseLines.qty,
      unitCost: purchaseLines.unitCost,
      onHandBefore: purchaseLines.onHandBefore,
      avgCostBefore: purchaseLines.avgCostBefore,
      lastCostBefore: purchaseLines.lastCostBefore,
      lastSupplierNameBefore: beforeSuppliers.name,
      costChanged: purchaseLines.costChanged,
      defaultPrice: products.defaultPrice,
      sellPriceBefore: purchaseLines.sellPriceBefore,
    })
    .from(purchaseLines)
    .innerJoin(products, eq(products.id, purchaseLines.productId))
    .leftJoin(beforeSuppliers, eq(beforeSuppliers.id, purchaseLines.lastSupplierIdBefore))
    .where(eq(purchaseLines.purchaseId, id))
    .orderBy(asc(products.name));

  const lines: PurchaseLineView[] = rows.map(({ onHandBefore, avgCostBefore, ...l }) => ({
    ...l,
    onHandAfter: onHandBefore + l.qty,
    avgCostAfter: weightedAverage(onHandBefore, avgCostBefore, l.qty, l.unitCost),
  }));
  return { ...p, createdAt: p.createdAt.toISOString(), cancelledAt: p.cancelledAt?.toISOString() ?? null, lines };
}

/**
 * Whether any product of the purchase had a stock movement after it (another purchase, a sale, …), which
 * means a cancel could no longer put the cache back exactly. Checked two ways: a later movement in the
 * ledger, or a cache that is no longer what this purchase left.
 */
async function movedSince(tx: Db | Tx, purchaseId: string): Promise<boolean> {
  const [p] = await tx.select({ createdAt: purchases.createdAt, supplierId: purchases.supplierId }).from(purchases).where(eq(purchases.id, purchaseId));
  const lines = await tx.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, purchaseId));
  if (!p || lines.length === 0) return true;
  const productIds = lines.map((l) => l.productId);
  const [later] = await tx
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(and(inArray(stockMovements.productId, productIds), gte(stockMovements.createdAt, p.createdAt), or(isNull(stockMovements.sourceId), notInArray(stockMovements.sourceId, lines.map((l) => l.id)))))
    .limit(1);
  if (later) return true;
  const now = await tx.select().from(products).where(inArray(products.id, productIds));
  return lines.some((l) => {
    const product = now.find((x) => x.id === l.productId)!;
    return (
      product.onHand !== l.onHandBefore + l.qty ||
      product.avgCost !== weightedAverage(l.onHandBefore, l.avgCostBefore, l.qty, l.unitCost) ||
      product.lastCost !== l.unitCost ||
      product.lastSupplierId !== p.supplierId
    );
  });
}

/** Reads the lines; an Arabic message when one isn't valid. */
function readLines(value: unknown): Line[] | string {
  if (!Array.isArray(value) || value.length === 0) return 'ضيف منتج واحد على الأقل.';
  if (value.length > MAX_LINES) return `الشراء الواحد لحد ${MAX_LINES} منتج.`;
  const lines: Line[] = [];
  for (const v of value as Record<string, unknown>[]) {
    if (!v || typeof v !== 'object' || !isUuid(v.productId)) return 'البيانات مش مظبوطة.';
    if (!isWhole(v.qty, 1, MAX_QTY)) return 'الكمية لازم تكون رقم صحيح من 1 وطالع.';
    if (!isPiasters(v.unitCost)) return 'اكتب سعر شراء القطعة (صفر أو أكتر).';
    if (v.newPrice !== undefined && v.newPrice !== null && priceProblem(v.newPrice)) return 'اكتب سعر البيع الجديد (أكبر من صفر).';
    if (lines.some((l) => l.productId === v.productId)) return 'نفس المنتج متكرر في الشراء. خليه في سطر واحد.';
    lines.push({ productId: v.productId, qty: v.qty, unitCost: v.unitCost, ...(typeof v.newPrice === 'number' && { newPrice: v.newPrice }) });
  }
  return lines;
}

export function purchaseRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  /** What this user may see of a purchase: the owner everything; others only their own, costs per permission. */
  async function viewFor(user: Me, p: PurchaseView & { createdBy: string }) {
    const { createdBy: _, ...rest } = p;
    const view: PurchaseView = { ...(hideCosts(user, rest) as PurchaseView), lines: p.lines.map((l) => hideCosts(user, l) as PurchaseLineView) };
    if (user.role === 'owner') view.cancellable = p.cancelledAt === null && !(await movedSince(db, p.id));
    return view;
  }

  const mayView = (user: Me, p: { createdBy: string }) => user.role === 'owner' || p.createdBy === user.id;

  app.post('/', requirePermission('purchase'), async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body || !isUuid(body.id)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const id = body.id;

    // The same screen sent twice (double tap, retry after a lost answer): answer with the saved one.
    const saved = await loadPurchase(db, id);
    if (saved) {
      if (saved.createdBy !== user.id) return fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح شاشة شراء جديدة وجرّب تاني.');
      return c.json({ purchase: await viewFor(user, saved), repeated: true });
    }

    // The day: missing = today (Cairo); any past day; never the future.
    const today = cairoToday();
    if (body.purchasedOn !== undefined && body.purchasedOn !== null && !isDayText(body.purchasedOn)) return fail(c, 400, 'invalid_date', 'التاريخ مش مظبوط. اختار اليوم من التقويم.');
    const purchasedOn = (body.purchasedOn as string | null | undefined) ?? today;
    if (purchasedOn > today) return fail(c, 400, 'future_date', 'التاريخ ده لسه مجاش. اختار النهارده أو يوم فات.');
    const pastDated = purchasedOn < today;

    // Supplier: required for today's purchases; a past-dated one may say "مش فاكر" (null).
    let supplierId: string | null = null;
    if (!(body.supplierId === null && pastDated)) {
      const [supplier] = isUuid(body.supplierId) ? await db.select().from(suppliers).where(eq(suppliers.id, body.supplierId)) : [];
      if (!supplier) return fail(c, 400, 'missing_supplier', pastDated ? 'اختار اشترينا من مين، أو "مش فاكر".' : 'اختار اشترينا من مين.');
      if (!supplier.active) return fail(c, 400, 'supplier_inactive', `المورّد "${supplier.name}" متوقف. اختار مورّد تاني أو شغّله من صفحة المورّدين.`);
      supplierId = supplier.id;
    }
    // A past-dated purchase was never paid from today's drawer: always "من برا الدرج", whatever was sent.
    if (!pastDated && body.paidFrom !== 'drawer' && body.paidFrom !== 'outside') return fail(c, 400, 'missing_paid_from', 'اختار الفلوس اتدفعت منين.');
    const paidFrom: PaidFrom = pastDated ? 'outside' : (body.paidFrom as PaidFrom);
    const lines = readLines(body.lines);
    if (typeof lines === 'string') return fail(c, 400, 'invalid_lines', lines);
    const total = lines.reduce((sum, l) => sum + l.qty * l.unitCost, 0);
    if (total > MAX_PIASTERS) return fail(c, 400, 'invalid_lines', 'إجمالي الشراء كبير قوي. قسّمه على أكتر من شراء.');
    const owner = user.role === 'owner';
    if (!owner && lines.some((l) => l.newPrice !== undefined)) return fail(c, 403, 'forbidden', 'سعر البيع بيغيّره صاحب المحل بس.');

    // Paid now: missing = all of it. Something left (owed to the supplier) is the owner's only, needs a supplier,
    // and may have a due day (not before the purchase day).
    let paidNow = total;
    if (body.paidNow !== undefined && body.paidNow !== null) {
      if (!isPiasters(body.paidNow) || body.paidNow > total) return fail(c, 400, 'invalid_paid_now', `اكتب دفعنا كام: من صفر لحد الإجمالي (${formatMoney(total)}).`);
      paidNow = body.paidNow;
    }
    if (paidNow < total && !owner) return fail(c, 403, 'forbidden', 'الدفع الجزئي (والباقي يتدفع بعدين) لصاحب المحل بس. سجّل الشراء مدفوع كله.');
    if (paidNow < total && supplierId === null) return fail(c, 400, 'unpaid_no_supplier', 'لما المورّد "مش فاكر"، الشراء لازم يبقى مدفوع كله: مفيش حد نسجل عليه الباقي.');
    let dueOn: string | null = null;
    if (body.dueOn !== undefined && body.dueOn !== null && body.dueOn !== '') {
      if (!isDayText(body.dueOn)) return fail(c, 400, 'invalid_due', 'ميعاد السداد مش مظبوط. اختار اليوم من التقويم.');
      if (paidNow === total) return fail(c, 400, 'invalid_due', 'ميعاد السداد بيتكتب بس لما يكون فيه باقي.');
      if (body.dueOn < purchasedOn) return fail(c, 400, 'invalid_due', 'ميعاد السداد قبل يوم الشراء.');
      dueOn = body.dueOn;
    }
    const found = await db.select({ id: products.id }).from(products).where(inArray(products.id, lines.map((l) => l.productId)));
    if (found.length !== lines.length) return fail(c, 400, 'unknown_product', 'فيه منتج مش موجود. حدّث الصفحة وجرّب تاني.');

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(purchases)
        .values({ id, supplierId, purchasedOn, paidFrom, total, paidNow, dueOn, createdBy: user.id })
        .onConflictDoNothing()
        .returning({ id: purchases.id, number: purchases.number });
      if (!inserted) return false; // saved a moment ago by the same screen
      // Lock the products (in a fixed order) so two purchases of the same product never mix up the average.
      const locked = await tx.select().from(products).where(inArray(products.id, lines.map((l) => l.productId))).orderBy(asc(products.id)).for('update');
      for (const line of lines) {
        const p = locked.find((x) => x.id === line.productId)!;
        const costChanged = p.lastCost !== line.unitCost;
        const newPrice = line.newPrice !== undefined && line.newPrice !== p.defaultPrice ? line.newPrice : null;
        const [pl] = await tx
          .insert(purchaseLines)
          .values({
            purchaseId: id,
            productId: p.id,
            qty: line.qty,
            unitCost: line.unitCost,
            onHandBefore: p.onHand,
            avgCostBefore: p.avgCost,
            lastCostBefore: p.lastCost,
            lastSupplierIdBefore: p.lastSupplierId,
            costChanged,
            sellPriceBefore: newPrice === null ? null : p.defaultPrice,
          })
          .returning({ id: purchaseLines.id });
        await tx.insert(stockMovements).values({ productId: p.id, type: 'purchase', qtyDelta: line.qty, unitCost: line.unitCost, sourceId: pl!.id, createdBy: user.id });
        if (costChanged) {
          await tx.insert(priceHistory).values({ productId: p.id, kind: 'cost', price: line.unitCost, supplierId, source: 'purchase', sourceId: pl!.id, createdBy: user.id });
        }
        if (newPrice !== null) {
          await tx.insert(priceHistory).values({ productId: p.id, kind: 'sell', price: newPrice, source: 'purchase', sourceId: pl!.id, reason: newPriceReason(inserted.number), createdBy: user.id });
        }
        await tx
          .update(products)
          .set({
            onHand: p.onHand + line.qty,
            avgCost: weightedAverage(p.onHand, p.avgCost, line.qty, line.unitCost),
            lastCost: line.unitCost,
            lastSupplierId: supplierId,
            ...(newPrice !== null && { defaultPrice: newPrice }),
          })
          .where(eq(products.id, p.id));
      }
      return true;
    });

    const purchase = (await loadPurchase(db, id))!;
    if (!created && purchase.createdBy !== user.id) return fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح شاشة شراء جديدة وجرّب تاني.');
    return c.json({ purchase: await viewFor(user, purchase), repeated: !created }, created ? 201 : 200);
  });

  app.get('/:id', requirePermission('purchase'), async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const p = isUuid(id) ? await loadPurchase(db, id) : undefined;
    if (!p || !mayView(user, p)) return notFound(c);
    return c.json({ purchase: await viewFor(user, p) });
  });

  // Owner decision 4: cancel while none of its products was bought or sold since. Stock, average cost,
  // last cost and last supplier go back exactly; a selling price set by the purchase goes back too (a new
  // price_history row), unless it was changed again since; the purchase stays, marked cancelled; nothing is
  // deleted. What was paid when buying stays paid (owner adjustments item 12: a credit with the supplier).
  app.post('/:id/cancel', requireOwner, async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    if (!isUuid(id)) return notFound(c);

    const outcome = await db.transaction(async (tx) => {
      const [p] = await tx.select().from(purchases).where(eq(purchases.id, id)).for('update');
      if (!p) return 'not_found' as const;
      if (p.cancelledAt) return 'already' as const;
      const lines = await tx.select().from(purchaseLines).where(eq(purchaseLines.purchaseId, id));
      const locked = await tx
        .select({ id: products.id, defaultPrice: products.defaultPrice })
        .from(products)
        .where(inArray(products.id, lines.map((l) => l.productId)))
        .orderBy(asc(products.id))
        .for('update');
      if (await movedSince(tx, id)) return 'moved' as const;
      const setPrices = await tx
        .select({ sourceId: priceHistory.sourceId, price: priceHistory.price })
        .from(priceHistory)
        .where(and(eq(priceHistory.kind, 'sell'), eq(priceHistory.source, 'purchase'), inArray(priceHistory.sourceId, lines.map((l) => l.id))));

      for (const l of lines) {
        await tx.insert(stockMovements).values({ productId: l.productId, type: 'purchase', qtyDelta: -l.qty, unitCost: l.unitCost, sourceId: l.id, createdBy: user.id });
        await tx
          .update(products)
          .set({ onHand: sql`${products.onHand} - ${l.qty}`, avgCost: l.avgCostBefore, lastCost: l.lastCostBefore, lastSupplierId: l.lastSupplierIdBefore })
          .where(eq(products.id, l.productId));
        if (l.costChanged && l.lastCostBefore !== null) {
          await tx.insert(priceHistory).values({
            productId: l.productId,
            kind: 'cost',
            price: l.lastCostBefore,
            supplierId: l.lastSupplierIdBefore,
            source: 'manual',
            sourceId: l.id,
            reason: cancelReason(p.number),
            createdBy: user.id,
          });
        }
        const setPrice = setPrices.find((x) => x.sourceId === l.id)?.price;
        const priceNow = locked.find((x) => x.id === l.productId)!.defaultPrice;
        if (l.sellPriceBefore !== null && setPrice === priceNow) {
          await tx.update(products).set({ defaultPrice: l.sellPriceBefore }).where(eq(products.id, l.productId));
          await tx.insert(priceHistory).values({ productId: l.productId, kind: 'sell', price: l.sellPriceBefore, source: 'manual', sourceId: l.id, reason: cancelReason(p.number), createdBy: user.id });
        }
      }
      await tx.update(purchases).set({ cancelledAt: sql`now()`, cancelledBy: user.id }).where(and(eq(purchases.id, id), isNull(purchases.cancelledAt)));
      return 'done' as const;
    });

    if (outcome === 'not_found') return notFound(c);
    if (outcome === 'already') return fail(c, 409, 'already_cancelled', 'الشراء ده اتلغى قبل كده.');
    if (outcome === 'moved') {
      return fail(c, 409, 'moved_since', 'مينفعش نلغي الشراء ده: فيه منتج منه اتباع أو اتشرى تاني بعده. لو فيه غلط في الكمية، صلّحه بالجرد.');
    }
    return c.json({ purchase: await viewFor(user, (await loadPurchase(db, id))!) });
  });

  return app;
}

