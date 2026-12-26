// Shapes the purchasing API sends (block 03). Fields marked "costs" are missing for users who may not
// see costs (owner decision 5): they are listed in COST_FIELDS (src/server/costs.ts).

import type { AlertSummary } from './alerts.ts';
import type { HomeDrawer, TodaySales } from './sales.ts';

export type PaidFrom = 'drawer' | 'outside';

export const PAID_FROM_LABELS: Record<PaidFrom, string> = { outside: 'من برا الدرج', drawer: 'من الدرج' };

/** Today in Cairo as YYYY-MM-DD (a purchase's default date). */
export function cairoToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** A real calendar day written YYYY-MM-DD. */
export function isDayText(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const SUPPLIER_NAME_MAX = 120;
export const SUPPLIER_AREA_MAX = 60;
export const SUPPLIER_PHONE_MAX = 30;
export const SUPPLIER_NOTES_MAX = 300;

/** A supplier as the purchase screen sees it (active ones only). */
export type SupplierOption = { id: string; name: string; area: string | null };

/** A supplier on the owner's suppliers page. */
export type Supplier = SupplierOption & {
  phone: string | null;
  notes: string | null;
  active: boolean;
  purchaseCount: number; // cancelled purchases not counted
  lastPurchaseOn: string | null; // YYYY-MM-DD, the latest purchase date
  /** What we still owe them: Σ totals (not cancelled) − Σ paid when buying (cancelled too) − Σ payments. Below 0 = credit with them. */
  balance: number;
  /** Something is owed and a purchase's rest is past its due day. */
  overdue: boolean;
};

export const PAYMENT_NOTE_MAX = 200;

/** Money paid to a supplier later (owner only). */
export type SupplierPayment = {
  id: string;
  amount: number;
  paidOn: string; // YYYY-MM-DD
  paidFrom: PaidFrom;
  note: string | null;
  createdByName: string;
  createdAt: string;
};

/** Where a product's cost came from, one per supplier (latest), newest first. costs. */
export type SupplierPrice = {
  supplierId: string | null; // null: "مش فاكر" (a past-dated purchase, or an old opening-stock row)
  supplierName: string | null;
  area: string | null;
  price: number;
  at: string; // the purchase date (YYYY-MM-DD), or when an old opening row was saved (ISO)
  source: 'opening' | 'purchase'; // 'opening': rows from the opening-stock screen that was removed (owner review)
  purchaseId: string | null;
  purchaseNumber: number | null;
};

/** One row of "آخر العمليات" on the product page (quantities only, no costs). */
export type MovementKind = 'opening' | 'opening_fix' | 'purchase' | 'purchase_cancel' | 'sale' | 'return' | 'adjustment';
export type ProductMovement = {
  id: string;
  kind: MovementKind;
  qty: number; // signed
  at: string; // a purchase's date (YYYY-MM-DD); otherwise when it was saved (ISO)
  purchaseId: string | null;
  purchaseNumber: number | null;
  saleId: string | null; // block 04
  saleNumber: number | null;
  returnId: string | null; // block 05: a return's movement (resellable pieces back on the shelf)
  returnNumber: number | null;
  countId: string | null; // block 05: a stock count's adjustment
  countNumber: number | null;
  byName: string;
};

export type PurchaseLineView = {
  id: string;
  productId: string;
  productName: string;
  altName: string | null;
  qty: number;
  onHandAfter: number; // stock right after this purchase
  defaultPrice: number; // the selling price now
  sellPriceBefore: number | null; // the selling price before, when this line set a new one (owner)
  // costs:
  unitCost?: number;
  lastCostBefore?: number | null;
  lastSupplierNameBefore?: string | null;
  costChanged?: boolean;
  avgCostAfter?: number;
};

export type PurchaseView = {
  id: string;
  number: number;
  supplierId: string | null; // null: "مش فاكر"
  supplierName: string | null;
  purchasedOn: string; // YYYY-MM-DD
  paidFrom: PaidFrom;
  total: number;
  paidNow?: number; // costs: paid when buying (the rest was owed to the supplier)
  dueOn?: string | null; // costs: day to pay the rest by
  createdAt: string;
  createdByName: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
  lines: PurchaseLineView[];
  /** Owner only: may it still be cancelled (none of its products moved since)? */
  cancellable?: boolean;
};

/** Owner's supplier page: what we bought from them. */
export type SupplierDetail = {
  supplier: Supplier;
  monthTotal: number; // purchases dated in this Cairo month, cancelled ones not counted
  lastPurchase: { id: string; number: number; purchasedOn: string } | null;
  products: {
    productId: string;
    name: string;
    altName: string | null;
    price: number;
    at: string;
    source: 'opening' | 'purchase';
    purchaseId: string | null;
    purchaseNumber: number | null;
    sameSince: string; // this supplier's price has been the same since
    other: { supplierName: string; price: number; at: string; source: 'opening' | 'purchase' } | null; // cheapest other supplier
  }[];
  purchases: {
    id: string;
    number: number;
    purchasedOn: string;
    total: number;
    paidNow: number; // paid when buying; stays paid if cancelled
    dueOn: string | null;
    paidFrom: PaidFrom;
    pieces: number;
    lines: { name: string; qty: number }[];
    cancelled: boolean;
  }[];
  payments: SupplierPayment[]; // newest first
};

/** Owner home (decision 14; block 04 decision 18 adds today's sales, the drawer and sales in the operations). */
export type HomeSummary = {
  stock: { pieces: number; value: number; products: number };
  today: TodaySales;
  drawer: HomeDrawer;
  // Purchases, sales and returns (block 05), latest entered first.
  operations: (
    | { kind: 'purchase'; id: string; number: number; purchasedOn: string; byName: string; supplierName: string | null; names: string[]; pieces: number; total: number; cancelled: boolean }
    | { kind: 'sale'; id: string; number: number; at: string; byName: string; names: string[]; pieces: number; total: number; flagged: boolean }
    | { kind: 'return'; id: string; number: number; at: string; byName: string; names: string[]; pieces: number; total: number; saleId: string; saleNumber: number }
  )[];
  // Block 05, "محتاج انتباهك" (mockups/home-owner.html): unseen alerts and products running low (قليل or خلصان).
  attention: { alerts: AlertSummary; low: { id: string; name: string; onHand: number }[] };
};
