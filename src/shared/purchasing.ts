// Shapes the purchasing API sends (block 03). Fields marked "costs" are missing for users who may not
// see costs (owner decision 5): they are listed in COST_FIELDS (src/server/costs.ts).

export type PaidFrom = 'drawer' | 'outside';

export const PAID_FROM_LABELS: Record<PaidFrom, string> = { outside: 'من برا الدرج', drawer: 'من الدرج' };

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
  lastPurchaseAt: string | null;
  inOpening: boolean; // named in the opening stock (from the notebook)
};

/** Where a product's cost came from, one per supplier (latest), newest first. costs. */
export type SupplierPrice = {
  supplierId: string | null; // null: "مش فاكر" in the opening stock
  supplierName: string | null;
  area: string | null;
  price: number;
  at: string;
  source: 'opening' | 'purchase';
  purchaseId: string | null;
  purchaseNumber: number | null;
};

/** One row of "آخر العمليات" on the product page (quantities only, no costs). */
export type MovementKind = 'opening' | 'opening_fix' | 'purchase' | 'purchase_cancel' | 'sale' | 'return' | 'adjustment';
export type ProductMovement = {
  id: string;
  kind: MovementKind;
  qty: number; // signed
  at: string;
  purchaseId: string | null;
  purchaseNumber: number | null;
  byName: string;
};

export type PurchaseLineView = {
  id: string;
  productId: string;
  productName: string;
  altName: string | null;
  qty: number;
  onHandAfter: number; // stock right after this purchase
  defaultPrice: number;
  minPrice: number;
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
  supplierId: string;
  supplierName: string;
  paidFrom: PaidFrom;
  total: number;
  createdAt: string;
  createdByName: string;
  cancelledAt: string | null;
  cancelledByName: string | null;
  lines: PurchaseLineView[];
  /** Owner only: may it still be cancelled (none of its products moved since)? */
  cancellable?: boolean;
};

/** A product on the owner's opening-stock screen. */
export type OpeningRow = {
  productId: string;
  name: string;
  altName: string | null;
  barcodes: string[];
  /** null: no opening yet (the screen lists these to fill in). */
  opening: { at: string; qty: number; unitCost: number; supplierId: string | null; supplierName: string | null } | null;
  /** Correction allowed: the product has no purchase or sale yet (owner decision 1). */
  canRedo: boolean;
  /** A product that was bought or sold before it got an opening can't get one any more. */
  hasMovements: boolean;
};

/** Owner's supplier page: what we bought from them. */
export type SupplierDetail = {
  supplier: Supplier;
  monthTotal: number; // this Cairo month, cancelled purchases not counted
  lastPurchase: { id: string; number: number; at: string } | null;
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
  purchases: { id: string; number: number; at: string; total: number; paidFrom: PaidFrom; pieces: number; lines: { name: string; qty: number }[]; cancelled: boolean }[];
};

/** Owner home (decision 14). */
export type HomeSummary = {
  stock: { pieces: number; value: number; products: number };
  operations: (
    | { kind: 'purchase'; id: string; number: number; at: string; byName: string; supplierName: string; names: string[]; pieces: number; total: number; cancelled: boolean }
    | { kind: 'opening'; at: string; byName: string; products: number; pieces: number; value: number; correction: boolean }
  )[];
};
