// Stock and cost rules shared by the server and the app (BUILD_PLAN.md §2, block 03 decisions).

/** Owner decision 11: one shop-wide limit. قليل = 1–3 pieces, خلصان = 0 or less, متوفر = more than 3. */
export const LOW_STOCK_MAX = 3;

export type StockLevel = 'ok' | 'low' | 'out';

export function stockLevel(onHand: number): StockLevel {
  if (onHand <= 0) return 'out';
  return onHand <= LOW_STOCK_MAX ? 'low' : 'ok';
}

export const STOCK_LEVEL_LABELS: Record<StockLevel, string> = { ok: 'متوفر', low: 'قليل', out: 'خلصان' };

/** Largest quantity on one purchase line (keeps money sums far inside integer range). */
export const MAX_QTY = 100_000;

/**
 * Weighted average cost after buying `qty` pieces at `unitCost` (BUILD_PLAN.md §2):
 * new_avg = (max(on_hand, 0) × avg_cost + qty × unit_cost) ÷ (max(on_hand, 0) + qty).
 * Negative stock counts as 0 (owner decision 2026-12-20). Rounded to whole piasters with Math.round
 * (half a piaster rounds up; owner decision 10: whole piasters).
 */
export function weightedAverage(onHand: number, avgCost: number, qty: number, unitCost: number): number {
  const held = Math.max(onHand, 0);
  if (held + qty <= 0) return avgCost;
  return Math.round((held * avgCost + qty * unitCost) / (held + qty));
}

/** 1 → "P-0001" (numbers may skip). */
export const purchaseNumber = (n: number) => `P-${String(n).padStart(4, '0')}`;

/** 1 → "S-0001" (block 04; numbers may skip). */
export const saleNumber = (n: number) => `S-${String(n).padStart(4, '0')}`;
