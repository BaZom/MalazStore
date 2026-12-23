// Tables added so far, block by block (full target schema: BUILD_PLAN.md §2).
import { boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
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
