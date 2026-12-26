// Reading the stock and cost ledgers (block 03): where each product's cost came from and its stock
// movements (block 04: sales show their S-number and sale time; block 05: returns their R-number, count adjustments their C-number). Writing happens in purchases.ts and sales.ts. Rows from the removed opening-stock screen (owner review
// 2026-12-23) are still read and shown as "رصيد افتتاحي".
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, purchaseLines, purchases, returnLines, returns, saleLines, sales, stockCountLines, stockCounts, stockMovements, suppliers, users } from './db/schema.ts';
import type { ProductMovement, SupplierPrice } from '../shared/purchasing.ts';
import type { Tx } from './body.ts';

/** One time a product got a cost: an old opening row (latest), or a purchase line that wasn't cancelled. */
export type CostEvent = {
  productId: string;
  supplierId: string | null;
  supplierName: string | null;
  area: string | null;
  price: number;
  at: Date; // when it was entered: events are in this order (average cost follows entry order)
  on: string; // shown date: the purchase date (YYYY-MM-DD), or when the opening row was saved (ISO)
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
      on: purchases.purchasedOn,
      purchaseId: purchases.id,
      purchaseNumber: purchases.number,
    })
    .from(purchaseLines)
    .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .leftJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .where(and(inArray(purchaseLines.productId, productIds), isNull(purchases.cancelledAt)))
    .orderBy(asc(purchases.createdAt), asc(purchases.number));

  const add = (e: CostEvent) => result.set(e.productId, [...(result.get(e.productId) ?? []), e]);
  for (const o of latestOpening.values()) add({ ...o, on: o.at.toISOString(), source: 'opening', purchaseId: null, purchaseNumber: null });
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
      at: e.on,
      source: e.source,
      purchaseId: e.purchaseId,
      purchaseNumber: e.purchaseNumber,
    }));
}

/** A product's latest stock movements, newest (entered) first. */
export async function productMovements(db: Db, productId: string, limit = 8): Promise<ProductMovement[]> {
  const rows = await db
    .select({
      id: stockMovements.id,
      type: stockMovements.type,
      qty: stockMovements.qtyDelta,
      at: stockMovements.createdAt,
      byName: users.displayName,
      purchaseId: purchases.id,
      purchaseNumber: purchases.number,
      purchasedOn: purchases.purchasedOn,
      saleId: sales.id,
      saleNumber: sales.number,
      soldAt: sales.createdAt,
      returnId: returns.id,
      returnNumber: returns.number,
      countId: stockCounts.id,
      countNumber: stockCounts.number,
    })
    .from(stockMovements)
    .innerJoin(users, eq(users.id, stockMovements.createdBy))
    .leftJoin(purchaseLines, eq(purchaseLines.id, stockMovements.sourceId))
    .leftJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
    .leftJoin(saleLines, eq(saleLines.id, stockMovements.sourceId))
    .leftJoin(sales, eq(sales.id, saleLines.saleId))
    .leftJoin(returnLines, eq(returnLines.id, stockMovements.sourceId))
    .leftJoin(returns, eq(returns.id, returnLines.returnId))
    .leftJoin(stockCountLines, eq(stockCountLines.id, stockMovements.sourceId))
    .leftJoin(stockCounts, eq(stockCounts.id, stockCountLines.countId))
    .where(eq(stockMovements.productId, productId))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.qtyDelta))
    .limit(limit);

  // A stock count's adjustment points at its count line ("تعديل جرد C-0001"); older adjustments are corrections from the
  // removed opening-stock screen.
  return rows.map((r) => ({
    id: r.id,
    kind: r.type === 'purchase' ? (r.qty < 0 ? 'purchase_cancel' : 'purchase') : r.type === 'adjustment' && r.countId === null ? 'opening_fix' : r.type,
    qty: r.qty,
    at: r.type === 'purchase' && r.qty > 0 && r.purchasedOn ? r.purchasedOn : (r.soldAt ?? r.at).toISOString(),
    purchaseId: r.purchaseId,
    purchaseNumber: r.purchaseNumber,
    saleId: r.saleId,
    saleNumber: r.saleNumber,
    returnId: r.returnId,
    returnNumber: r.returnNumber,
    countId: r.countId,
    countNumber: r.countNumber,
    byName: r.byName,
  }));
}

