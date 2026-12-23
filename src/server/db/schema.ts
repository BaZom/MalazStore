// Tables added so far, block by block (full target schema: BUILD_PLAN.md §2).
import { boolean, check, date, index, integer, pgEnum, pgTable, serial, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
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
    defaultPrice: integer().notNull(),
    minPrice: integer().notNull(),
    onHand: integer().notNull().default(0), // cache of stock_movements (block 03); may go below 0
    avgCost: integer().notNull().default(0),
    lastCost: integer(),
    lastSupplierId: uuid().references(() => suppliers.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('products_default_price_check', sql`${t.defaultPrice} >= 0`),
    check('products_min_price_check', sql`${t.minPrice} >= 0`),
    index('products_name_idx').using('btree', sql`lower(${t.name})`),
  ],
);

export const productBarcodes = pgTable(
  'product_barcodes',
  {
    barcode: text().primaryKey(), // one barcode belongs to one product only
    productId: uuid().notNull().references(() => products.id),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('product_barcodes_product_idx').on(t.productId)],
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
    minPrice: integer(), // sell rows only
    supplierId: uuid().references(() => suppliers.id), // cost rows only
    source: priceSource().notNull(),
    sourceId: uuid(), // purchase_line id for purchase rows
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
    note: text(),
    createdBy: uuid().notNull().references(() => users.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Owner decision 4: a purchase is never edited or deleted; the owner may cancel it (the row stays).
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledBy: uuid().references(() => users.id),
  },
  (t) => [check('purchases_total_check', sql`${t.total} >= 0`), index('purchases_supplier_idx').on(t.supplierId, t.createdAt)],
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
