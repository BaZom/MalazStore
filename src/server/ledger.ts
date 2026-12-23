// Reading the stock and cost ledgers (block 03): where each product's cost came from, its stock
// movements, and its opening stock. Writing happens in purchases.ts and opening.ts.
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, purchaseLines, purchases, stockMovements, suppliers, users } from './db/schema.ts';
import type { ProductMovement, SupplierPrice } from '../shared/purchasing.ts';
import type { Tx } from './body.ts';

/** Reason on the price_history row of an opening correction (owner decision 1). */
export const OPENING_FIX_REASON = 'تصحيح الرصيد الافتتاحي';

/** One time a product got a cost: its (latest) opening, or a purchase line that wasn't cancelled. */
export type CostEvent = {
  productId: string;
  supplierId: string | null;
  supplierName: string | null;
  area: string | null;
  price: number;
  at: Date;
  source: 'opening' | 'purchase';
  purchaseId: string | null;
  purchaseNumber: number | null;
};

/** Cost events per product, oldest first. A corrected opening replaces the earlier one. */
export async function costEvents(db: Db | Tx, productIds: string[]): Promise<Map<string, CostEvent[]>> {
  const result = new Map<string, CostEvent[]>();
  if (productIds.length === 0) return result;

  const openings = await db
    .select({ productId: priceHistory.productId, supplierId: priceHistory.supplierId, supplierName: suppliers.name, area: suppliers.area, price: priceHistory.price, at: priceHistory.createdAt })
    .from(priceHistory)
    .leftJoin(suppliers, eq(suppliers.id, priceHistory.supplierId))
    .where(and(eq(priceHistory.kind, 'cost'), eq(priceHistory.source, 'opening'), inArray(priceHistory.productId, productIds)))
    .orderBy(asc(priceHistory.createdAt));
  const latestOpening = new Map<string, (typeof openings)[number]>();
  for (const o of openings) latestOpening.set(o.productId, o);

  const bought = await db
    .select({
      productId: purchaseLines.productId,
      supplierId: purchases.supplierId,
      supplierName: suppliers.name,
      area: suppliers.area,
      price: purchaseLines.unitCost,
      at: purchases.createdAt,
      purchaseId: purchases.id,
      purchaseNumber: purchases.number,
    })
    .from(purchaseLines)
    .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .where(and(inArray(purchaseLines.productId, productIds), isNull(purchases.cancelledAt)))
    .orderBy(asc(purchases.createdAt), asc(purchases.number));

  const add = (e: CostEvent) => result.set(e.productId, [...(result.get(e.productId) ?? []), e]);
  for (const o of latestOpening.values()) add({ ...o, source: 'opening', purchaseId: null, purchaseNumber: null });
  for (const b of bought) add({ ...b, source: 'purchase' });
  for (const list of result.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());
  return result;
}

/** The latest price at each supplier, newest first ("اشتريناه منين؟", "قارن المورّدين"). */
export function supplierPrices(events: CostEvent[]): SupplierPrice[] {
  const latest = new Map<string | null, CostEvent>();
  for (const e of events) latest.set(e.supplierId, e);
  return [...latest.values()]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((e) => ({
      supplierId: e.supplierId,
      supplierName: e.supplierName,
      area: e.area,
      price: e.price,
      at: e.at.toISOString(),
      source: e.source,
      purchaseId: e.purchaseId,
      purchaseNumber: e.purchaseNumber,
    }));
}

/** Opening stock of some products: its price_history rows (oldest first) and the movements they wrote. */
export async function openingState(db: Db | Tx, productIds: string[]) {
  const state = new Map<string, { rows: { id: string; price: number; supplierId: string | null; at: Date }[]; openingQty: number; otherMovements: number }>();
  if (productIds.length === 0) return state;
  for (const id of productIds) state.set(id, { rows: [], openingQty: 0, otherMovements: 0 });

  const rows = await db
    .select({ id: priceHistory.id, productId: priceHistory.productId, price: priceHistory.price, supplierId: priceHistory.supplierId, at: priceHistory.createdAt })
    .from(priceHistory)
    .where(and(eq(priceHistory.kind, 'cost'), eq(priceHistory.source, 'opening'), inArray(priceHistory.productId, productIds)))
    .orderBy(asc(priceHistory.createdAt));
  const openingIds = new Set(rows.map((r) => r.id));
  for (const { productId, ...r } of rows) state.get(productId)!.rows.push(r);

  const moves = await db
    .select({ productId: stockMovements.productId, sourceId: stockMovements.sourceId, qtyDelta: stockMovements.qtyDelta })
    .from(stockMovements)
    .where(inArray(stockMovements.productId, productIds));
  for (const m of moves) {
    const s = state.get(m.productId)!;
    // Opening movements and opening corrections point at their price_history row; everything else is a purchase, sale, …
    if (m.sourceId && openingIds.has(m.sourceId)) s.openingQty += m.qtyDelta;
    else s.otherMovements += 1;
  }
  return state;
}

/** A product's latest stock movements, newest first, plus its opening when it had 0 pieces (no movement). */
export async function productMovements(db: Db, productId: string, limit = 8): Promise<ProductMovement[]> {
  const rows = await db
    .select({
      id: stockMovements.id,
      type: stockMovements.type,
      qty: stockMovements.qtyDelta,
      at: stockMovements.createdAt,
      sourceId: stockMovements.sourceId,
      byName: users.displayName,
      purchaseId: purchases.id,
      purchaseNumber: purchases.number,
    })
    .from(stockMovements)
    .innerJoin(users, eq(users.id, stockMovements.createdBy))
    .leftJoin(purchaseLines, eq(purchaseLines.id, stockMovements.sourceId))
    .leftJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .where(eq(stockMovements.productId, productId))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.qtyDelta))
    .limit(limit);

  const list: ProductMovement[] = rows.map((r) => ({
    id: r.id,
    kind: r.type === 'purchase' ? (r.qty < 0 ? 'purchase_cancel' : 'purchase') : r.type === 'adjustment' && r.purchaseId === null ? 'opening_fix' : r.type,
    qty: r.qty,
    at: r.at.toISOString(),
    purchaseId: r.purchaseId,
    purchaseNumber: r.purchaseNumber,
    byName: r.byName,
  }));
  // Block 05 adds stock-count adjustments; until then every adjustment is an opening correction.

  if (!rows.some((r) => r.type === 'opening') && rows.length < limit) {
    const [opening] = await db
      .select({ id: priceHistory.id, at: priceHistory.createdAt, byName: users.displayName })
      .from(priceHistory)
      .innerJoin(users, eq(users.id, priceHistory.createdBy))
      .where(and(eq(priceHistory.productId, productId), eq(priceHistory.kind, 'cost'), eq(priceHistory.source, 'opening')))
      .orderBy(asc(priceHistory.createdAt))
      .limit(1);
    if (opening) list.push({ id: opening.id, kind: 'opening', qty: 0, at: opening.at.toISOString(), purchaseId: null, purchaseNumber: null, byName: opening.byName });
  }
  return list;
}
