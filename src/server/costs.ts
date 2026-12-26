// Employees never see costs or profit (CLAUDE.md), nor the supplier (block 02 decision 10). Later blocks
// pass every product / report row through hideCosts before sending it, and add new cost fields to COST_FIELDS.
import { can, type Me } from '../shared/permissions.ts';

export const COST_FIELDS = [
  'avgCost',
  'lastCost',
  'lastSupplierId',
  'lastSupplierName',
  // block 03: purchase lines and product pages
  'unitCost',
  'lastCostBefore',
  'lastSupplierNameBefore',
  'costChanged',
  'avgCostAfter',
  'supplierPrices',
  // block 04: sales (unitCost on sale lines is listed above)
  'costTotal',
  // owner adjustments 2026-12-23: what was paid / is owed to suppliers (suppliers' balances and payments are on owner-only routes)
  'paidNow',
  'dueOn',
  'balance',
  'overdue',
  'payments',
  // block 05: returns (unitCost on return lines and returnable sale lines is listed above)
  'damagedCost',
  // block 05: stock counts and the operations log (unitCost on count lines is listed above)
  'costValue',
] as const;
type CostField = (typeof COST_FIELDS)[number];

/** A row whose cost fields may be missing. */
export type MaybeCosts<T> = Omit<T, CostField> & Partial<T>;

/** The row as-is for users who may see costs; otherwise a copy without the cost fields. */
export function hideCosts<T extends object>(user: Me, row: T): MaybeCosts<T> {
  if (can(user, 'viewCosts')) return row as MaybeCosts<T>;
  const copy = { ...row } as Record<string, unknown>;
  for (const field of COST_FIELDS) delete copy[field];
  return copy as MaybeCosts<T>;
}
