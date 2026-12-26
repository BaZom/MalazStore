// Tables added so far, block by block (full target schema: BUILD_PLAN.md §2).
import { boolean, check, date, index, integer, pgEnum, pgSequence, pgTable, serial, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const userRole = pgEnum('user_role', ['owner', 'employee']);

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  username: text().notNull().unique(),
  displayName: text().notNull(),
  passwordHash: text().notNull(),
  role: userRole().notNull().default('employee'),
  active: boolean().notNull().default(true),
  canSell: boolean().notNull().default(true),
  canDailyClose: boolean().notNull().default(true),
  canPurchase: boolean().notNull().default(false),
  canAddProducts: boolean().notNull().default(false),
  canReturn: boolean().notNull().default(false),
  canStockCount: boolean().notNull().default(false),
  canViewCosts: boolean().notNull().default(false),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const suppliers = pgTable('suppliers', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  area: text(),
  phone: text(),
  notes: text(),
  active: boolean().notNull().default(true),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// Money columns are integer piasters (1 EGP = 100).
export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    altName: text(),
    category: text(),
    defaultPrice: integer().notNull(), // the selling price: the reference for every sale (owner 2026-12-23: no minimum price)
    onHand: integer().notNull().default(0), // cache of stock_movements (block 03); may go below 0
    avgCost: integer().notNull().default(0),
    lastCost: integer(),
    lastSupplierId: uuid().references(() => suppliers.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('products_default_price_check', sql`${t.defaultPrice} >= 0`),
    index('products_name_idx').using('btree', sql`lower(${t.name})`),
  ],
);

// Owner adjustments 2026-12-23: every product has exactly one barcode, made by the app when the product is
// created (EAN-13 in the in-store range: "20" + the next number of shop_barcode_seq + check digit). Never
// changed or removed, so printed stickers keep working. Typed or factory barcodes are not used.
export const shopBarcodeSeq = pgSequence('shop_barcode_seq');

export const productBarcodes = pgTable(
  'product_barcodes',
  {
    barcode: text().primaryKey(), // one barcode belongs to one product only
    productId: uuid().notNull().references(() => products.id),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('product_barcodes_product_idx').on(t.productId), unique('product_barcodes_product_unique').on(t.productId)],
);

// Block 02: price ledger, append-only, one row per change (cost rows arrive with purchases in block 03).
export const priceKind = pgEnum('price_kind', ['cost', 'sell']);
export const priceSource = pgEnum('price_source', ['opening', 'purchase', 'manual']);

export const priceHistory = pgTable(
  'price_history',
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid().notNull().references(() => products.id),
    kind: priceKind().notNull(),
    price: integer().notNull(),
    minPrice: integer(), // old sell rows only (the minimum price was removed 2026-12-23; no longer written)
    supplierId: uuid().references(() => suppliers.id), // cost rows only
    source: priceSource().notNull(),
    sourceId: uuid(), // purchase_line id for purchase rows (cost, or a new selling price set on the purchase)
    reason: text(), // required for manual rows
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('price_history_price_check', sql`${t.price} >= 0`),
    index('price_history_product_idx').on(t.productId, t.createdAt),
  ],
);

// Block 03: purchasing and the stock ledger. Stock is never edited directly: every change is a
// stock_movements row, and products.on_hand / avg_cost / last_cost / last_supplier_id are caches
// updated in the same transaction.
export const movementType = pgEnum('movement_type', ['opening', 'purchase', 'sale', 'return', 'adjustment']);
export const paidFrom = pgEnum('paid_from', ['drawer', 'outside']);

export const purchases = pgTable(
  'purchases',
  {
    id: uuid().primaryKey().defaultRandom(), // made by the app per purchase screen: the same id twice = saved once
    number: serial().notNull().unique(), // P-0001 (numbers may skip)
    // null = "مش فاكر": allowed only on a past-dated purchase (stock already on the shelf, owner review 2026-12-23).
    supplierId: uuid().references(() => suppliers.id),
    // The day we bought it (Cairo): today, or a past day; never in the future. Reports count a purchase in
    // the month of this date; the average cost still follows the order purchases are entered (created_at).
    purchasedOn: date().notNull(),
    paidFrom: paidFrom().notNull(), // drawer money counts in the daily close (block 04); past-dated = outside
    total: integer().notNull(),
    // Owner adjustments 2026-12-23: what was paid when buying; the rest is owed to the supplier (owner only;
    // employees' purchases are fully paid). Stays counted as paid even if the purchase is cancelled later.
    paidNow: integer().notNull(),
    dueOn: date(), // optional day to pay the rest by; only when something is left
    note: text(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Owner decision 4: a purchase is never edited or deleted; the owner may cancel it (the row stays).
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledBy: uuid().references(() => users.id),
  },
  (t) => [
    check('purchases_total_check', sql`${t.total} >= 0`),
    check('purchases_paid_now_check', sql`${t.paidNow} >= 0 and ${t.paidNow} <= ${t.total}`),
    check('purchases_due_on_check', sql`${t.dueOn} is null or ${t.paidNow} < ${t.total}`),
    index('purchases_supplier_idx').on(t.supplierId, t.createdAt),
  ],
);

export const purchaseLines = pgTable(
  'purchase_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    purchaseId: uuid().notNull().references(() => purchases.id),
    productId: uuid().notNull().references(() => products.id),
    qty: integer().notNull(),
    unitCost: integer().notNull(),
    // The product's cache just before this purchase, so a cancel puts it back exactly.
    onHandBefore: integer().notNull(),
    avgCostBefore: integer().notNull(),
    lastCostBefore: integer(),
    lastSupplierIdBefore: uuid().references(() => suppliers.id),
    costChanged: boolean().notNull(), // this line wrote a price_history cost row
    // The selling price before, when this line set a new one (owner adjustments 2026-12-23, item 14); null = unchanged.
    sellPriceBefore: integer(),
  },
  (t) => [
    check('purchase_lines_qty_check', sql`${t.qty} > 0`),
    check('purchase_lines_unit_cost_check', sql`${t.unitCost} >= 0`),
    unique('purchase_lines_purchase_product_unique').on(t.purchaseId, t.productId), // owner decision 9: one line per product
    index('purchase_lines_product_idx').on(t.productId),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid().notNull().references(() => products.id),
    type: movementType().notNull(),
    qtyDelta: integer().notNull(),
    unitCost: integer().notNull(), // cost of these pieces
    sourceId: uuid(), // purchase_line id (purchase and its cancel), later sale_line …; price_history id on old opening rows
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('stock_movements_qty_delta_check', sql`${t.qtyDelta} <> 0`), index('stock_movements_product_idx').on(t.productId, t.createdAt)],
);

// Owner adjustments 2026-12-23: money paid to a supplier later, against the supplier's whole balance (not one
// purchase). Owner only. From the drawer counts in that day's close. The id is made on the device: the same
// id twice = saved once.
export const supplierPayments = pgTable(
  'supplier_payments',
  {
    id: uuid().primaryKey(),
    supplierId: uuid().notNull().references(() => suppliers.id),
    amount: integer().notNull(),
    paidOn: date().notNull(), // Cairo day; never in the future
    paidFrom: paidFrom().notNull(), // past days: always outside (like purchases)
    note: text(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('supplier_payments_amount_check', sql`${t.amount} > 0`), index('supplier_payments_supplier_idx').on(t.supplierId, t.paidOn)],
);

// Block 04: sales and the daily close. A sale's id is made on the device (the same id twice = saved once)
// and its time is the device's sale time (decision 8). The server sets each line's cost snapshot and flags;
// flags never block a sale. Prices are never touched by a sale.
export const sales = pgTable(
  'sales',
  {
    id: uuid().primaryKey(), // made on the device; same id = same sale
    number: serial().notNull().unique(), // S-0001, given when the server receives it (numbers may skip)
    total: integer().notNull(),
    cashReceived: integer().notNull(), // cash only in v1; never less than the total (decision 6, checked in code)
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull(), // when it was sold (device time; the server's if > 10 min ahead)
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(), // when the server got it
  },
  (t) => [
    check('sales_total_check', sql`${t.total} >= 0`),
    check('sales_cash_received_check', sql`${t.cashReceived} >= 0`),
    index('sales_created_at_idx').on(t.createdAt),
    index('sales_created_by_idx').on(t.createdBy, t.createdAt),
  ],
);

export const saleLines = pgTable(
  'sale_lines',
  {
    id: uuid().primaryKey(), // made on the device
    saleId: uuid().notNull().references(() => sales.id),
    productId: uuid().notNull().references(() => products.id),
    qty: integer().notNull(),
    unitPrice: integer().notNull(), // the agreed price
    unitCost: integer().notNull(), // products.avg_cost when the server saved it (0 = never bought, decision 14)
    // The selling price in force at the sale time (latest price_history sell row at or before it), set by the
    // server (owner adjustments 2026-12-23: replaces the minimum price the device sent).
    listPrice: integer().notNull(),
    onHandBefore: integer().notNull(), // server stock just before this line (decision 13)
    belowListPrice: boolean().notNull().default(false), // unit_price < list_price: flag, never a block
    stockWentNegative: boolean().notNull().default(false), // flag, never a block
  },
  (t) => [
    check('sale_lines_qty_check', sql`${t.qty} > 0`),
    check('sale_lines_unit_price_check', sql`${t.unitPrice} >= 0`),
    unique('sale_lines_sale_product_unique').on(t.saleId, t.productId), // decision 4: one line per product
    index('sale_lines_product_idx').on(t.productId),
  ],
);

// Block 05: returns, always from the original sale (BUILD_PLAN.md §2 "Return"; block 05 decisions 1–12). The id is
// made on the device (the same id twice = saved once); the time is the server's (returns need the net), and the
// return counts on its own Cairo day (decision 8). The refund is exactly what was paid (decision 4): Σ lines.
// Resellable pieces go back into stock with a `return` movement at the sale line's cost (decision 3); damaged ones
// don't, and their cost is a separate "بضاعة تالفة" loss (decision 5: return_lines with resellable = false × unit_cost).
export const returns = pgTable(
  'returns',
  {
    id: uuid().primaryKey(), // made on the device
    number: serial().notNull().unique(), // R-0001 (numbers may skip)
    saleId: uuid().notNull().references(() => sales.id),
    reason: text().notNull(),
    note: text(),
    total: integer().notNull(), // the refund: Σ return_lines.refund
    // Decisions 6–7: from the drawer counts in the return day's close; "outside" doesn't touch the drawer. A day
    // already closed takes "outside" only (checked in code).
    refundFrom: paidFrom().notNull(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('returns_total_check', sql`${t.total} >= 0`), index('returns_sale_idx').on(t.saleId), index('returns_created_at_idx').on(t.createdAt)],
);

export const returnLines = pgTable(
  'return_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    returnId: uuid().notNull().references(() => returns.id),
    saleLineId: uuid().notNull().references(() => saleLines.id), // Σ qty over all returns ≤ the sale line's qty (checked in code, rows locked)
    qty: integer().notNull(),
    resellable: boolean().notNull(), // false = damaged: no stock back, its cost is a loss
    refund: integer().notNull(), // qty × the sale line's unit price
    unitCost: integer().notNull(), // copied from the sale line
  },
  (t) => [
    check('return_lines_qty_check', sql`${t.qty} > 0`),
    check('return_lines_refund_check', sql`${t.refund} >= 0`),
    unique('return_lines_return_sale_line_unique').on(t.returnId, t.saleLineId), // one condition per product per return
    index('return_lines_sale_line_idx').on(t.saleLineId),
  ],
);

// Block 05: stock counts (BUILD_PLAN.md §2 "Inventory control"; block 05 decisions 13–18). One open draft at a time,
// shared on the server: anyone with "يجرد" enters counts, the last entry per product wins. Each line keeps the
// system number when it was entered (recorded_qty), so the difference is fixed as of the count (decision 13).
// Only the owner confirms: each difference becomes an `adjustment` stock movement (source = the line) at the
// average cost then; the average cost itself never changes. The owner may cancel an open count (the row stays).
export const countStatus = pgEnum('count_status', ['draft', 'confirmed', 'cancelled']);

export const stockCounts = pgTable(
  'stock_counts',
  {
    id: uuid().primaryKey().defaultRandom(),
    number: serial().notNull().unique(), // C-0001, given when the count starts (numbers may skip: a cancelled count keeps its number)
    status: countStatus().notNull().default('draft'),
    createdBy: uuid().notNull().references(() => users.id), // who entered the first line
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    version: integer().notNull().default(0), // +1 on every line entered: the owner confirms exactly the version reviewed
    confirmedBy: uuid().references(() => users.id),
    confirmedAt: timestamp({ withTimezone: true }),
    cancelledBy: uuid().references(() => users.id),
    cancelledAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('stock_counts_one_draft').on(t.status).where(sql`${t.status} = 'draft'`)],
);

export const stockCountLines = pgTable(
  'stock_count_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    countId: uuid().notNull().references(() => stockCounts.id),
    productId: uuid().notNull().references(() => products.id),
    recordedQty: integer().notNull(), // products.on_hand when this line was entered (the counter sees it, decision 17)
    actualQty: integer().notNull(), // counted on the shelf
    reason: text(), // required (at confirm) when actual ≠ recorded
    enteredBy: uuid().notNull().references(() => users.id), // the latest entry wins (decision 18)
    enteredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('stock_count_lines_actual_qty_check', sql`${t.actualQty} >= 0`),
    unique('stock_count_lines_count_product_unique').on(t.countId, t.productId),
    index('stock_count_lines_product_idx').on(t.productId),
  ],
);

// Block 05: owner alerts are read from the data itself (flagged sale lines, close and count differences, damaged
// returns, late sales; decision 20). This table only remembers which ones the owner marked as seen (decision 21).
export const alertReviews = pgTable(
  'alert_reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(), // an AlertKind (src/shared/alerts.ts)
    sourceId: uuid().notNull(), // the sale line / sale / daily close / count line / return line it is about
    reviewedBy: uuid().notNull().references(() => users.id),
    reviewedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('alert_reviews_kind_source_unique').on(t.kind, t.sourceId)],
);

export const dailyCloses = pgTable(
  'daily_closes',
  {
    id: uuid().primaryKey().defaultRandom(),
    day: date().notNull().unique(), // Cairo day; one close per day, never edited (decision 19)
    openingFloat: integer().notNull(), // = the latest earlier close's float_left (first close: typed in)
    cashSales: integer().notNull(), // snapshot of the day's numbers
    cashRefunds: integer().notNull(),
    cashOut: integer().notNull(), // paid from the drawer: purchases (what was paid then) + supplier payments
    expected: integer().notNull(), // opening_float + cash_sales − cash_refunds − cash_out
    counted: integer().notNull(),
    reason: text(), // required when counted ≠ expected
    floatLeft: integer().notNull(), // stays in the drawer for tomorrow
    closedBy: uuid().notNull().references(() => users.id),
    closedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('daily_closes_counted_check', sql`${t.counted} >= 0`),
    check('daily_closes_float_left_check', sql`${t.floatLeft} >= 0 and ${t.floatLeft} <= ${t.counted}`),
  ],
);

// Block 01: login sessions. The id is the SHA-256 (hex) of the random token kept in the cookie,
// so a leaked database never holds a usable session token.
export const sessions = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: uuid().notNull().references(() => users.id),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);
