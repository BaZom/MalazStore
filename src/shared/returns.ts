// Shapes and rules of the returns API (block 05), shared by the server and the app.
// Fields marked "costs" are missing for users who may not see costs (COST_FIELDS in src/server/costs.ts).

export const RETURN_REASONS = ['الزبون رجّعها', 'فيها عيب', 'استبدال بحاجة تانية'] as const;
export const RETURN_OTHER_REASON = 'سبب تاني';
export const RETURN_REASON_MAX = 200;
export const RETURN_NOTE_MAX = 300;

/** Decision 9: no time limit; the screen warns when the sale is older than this many days. */
export const RETURN_WARN_DAYS = 14;

/** How many recent sales of a product the search by product shows. */
export const RECENT_SALES_LIMIT = 10;

export type RefundFrom = 'drawer' | 'outside';

/** 1 → "R-0001" (numbers may skip). */
export const returnNumber = (n: number) => `R-${String(n).padStart(4, '0')}`;

/**
 * A sale number as scanned from the receipt's Code 128 ("S-0001") or typed ("S-1", "s 12", "0001", "١٢"),
 * or null when it isn't one.
 */
export function parseSaleNumber(text: string): number | null {
  const t = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const m = /^(?:[sS]\s*-?\s*)?(\d{1,9})$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

/** A sale line as the return screen sees it. */
export type ReturnableLine = {
  saleLineId: string;
  productId: string;
  productName: string;
  category: string | null;
  qty: number; // sold
  returned: number; // already returned (all earlier returns)
  returnable: number; // qty − returned
  unitPrice: number; // the price paid: the refund per piece (decision 4)
  onHand: number; // the product's stock now
  unitCost?: number; // costs: the sale line's cost snapshot
};

/** The drawer today, so the screen can tell where the refund may come from (decisions 6–7). */
export type DrawerNow = {
  day: string; // today (Cairo): a return counts on its own day (decision 8)
  closed: boolean; // today is already closed → the refund comes from outside the drawer only
  cash: number | null; // expected cash in the drawer now; null while the first close's float is unknown
};

/** GET /api/returns/sale. */
export type ReturnableSale = {
  id: string;
  number: number;
  createdAt: string;
  createdByName: string;
  total: number;
  lines: ReturnableLine[];
  drawer: DrawerNow;
};

/** GET /api/returns/recent?product=: recent sales with a product, for finding a sale without the receipt. */
export type RecentSale = {
  id: string;
  number: number;
  createdAt: string;
  createdByName: string;
  qty: number; // of this product
  unitPrice: number;
  returnable: number;
};

export type ReturnLineView = {
  id: string;
  saleLineId: string;
  productId: string;
  productName: string;
  qty: number;
  resellable: boolean;
  refund: number;
  onHand: number; // the product's stock now
  unitCost?: number; // costs
};

export type ReturnView = {
  id: string;
  number: number;
  saleId: string;
  saleNumber: number;
  reason: string;
  note: string | null;
  total: number; // the refund
  refundFrom: RefundFrom;
  createdAt: string;
  createdByName: string;
  lines: ReturnLineView[];
  damagedCost?: number; // costs: Σ qty × unit cost of the damaged pieces (a separate "بضاعة تالفة" loss)
};

/** POST /api/returns answer. */
export type ReturnSaved = { return: ReturnView; repeated: boolean };
