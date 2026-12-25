# Malaz Store — Build Plan

Custom web app for one family shop. Arabic-first (RTL), works in phone and PC browsers.
Follows `docs/design/Malaz_Store_Workflow_Designs.html` (original design, 6 blocks). Claude builds; owner of the project reviews every block.

---

## 1. Tech stack (agreed 2026-12-20)

| Part | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | One language for app, server and shared rules |
| App (phone + PC) | **React + Vite** | Simple, fast, easier offline than a server-rendered framework |
| Styling | **Plain CSS** ported from `mockups/assets/malaz.css` | The approved design is already written |
| Offline | **vite-plugin-pwa** (service worker) + **localStorage** (device copy + queue of unsent sales; owner 2026-12-26: no Dexie) | Works offline in the browser; "Add to Home Screen" optional |
| Server | **Hono** on Node, serves the API and the built app | One small process to run and deploy |
| Database | **PostgreSQL** (Docker locally) + **Drizzle** + SQL migrations | Transactions for stock and money; readable queries |
| Auth | Own sessions: argon2 password hash, httpOnly cookie, sessions table | Username + password only; no auth library |
| Validation | **Zod**, shared by client and server | One definition of a valid operation |
| Tests | **Vitest** only: money/stock logic + each block's "done when" gate against a test DB | Fast; no browser tests for now |
| Structure | One package: `src/client`, `src/server`, `src/shared`; **npm** | No monorepo tooling |
| CI | GitHub Actions: typecheck + tests on every PR | |
| Hosting | One small VPS, Docker Compose (app + Postgres), nightly off-server backup — set up at Block 04 | |

Repo: `github.com/BaZom/MalazStore`. One branch per block → PR → owner reviews (GitHub Desktop, then PR) → owner merges.

Money is stored as **integer piasters** (1 EGP = 100), never floats.
Arabic plurals via one shared helper (قطعة واحدة، قطعتين، 3 قطع، 11 قطعة).

---

## 2. Database schema (PostgreSQL)

**Rule: stock is never edited directly. Every change is a new row in `stock_movements`; `products.on_hand` is only a cache updated in the same transaction.**

This is the target schema. Once the Drizzle schema exists in `src/server/db/`, that code is the source of truth and this section is kept in step with it.

Conventions:
- Primary keys are `uuid`. Sales get their id **on the device**, so a sale sent twice (offline retry) is stored once.
- Money is `integer` **piasters** (1 EGP = 100). Quantities are `integer` pieces.
- Times are `timestamptz`; "a day" means the Cairo calendar day (`Africa/Cairo`).
- Nothing is deleted: rows are corrected by new rows. Human numbers (`S-0001`, `P-0001`…) come from the `number` column.

```mermaid
erDiagram
  users ||--o{ sessions : has
  suppliers ||--o{ purchases : "sold us"
  suppliers ||--o{ supplier_payments : "paid later"
  purchases ||--|{ purchase_lines : contains
  sales ||--|{ sale_lines : contains
  sales ||--o{ returns : "returned from"
  returns ||--|{ return_lines : contains
  sale_lines ||--o{ return_lines : "returned"
  stock_counts ||--|{ stock_count_lines : contains
  products ||--|| product_barcodes : "has"
  products ||--o{ purchase_lines : ""
  products ||--o{ sale_lines : ""
  products ||--o{ stock_count_lines : ""
  products ||--o{ stock_movements : "stock ledger"
  products ||--o{ price_history : "price ledger"
  suppliers ||--o{ price_history : "cost from"
  users ||--o{ sales : "created_by"
  users ||--o{ daily_closes : "closed_by"
```

```sql
create type user_role     as enum ('owner', 'employee');
create type movement_type as enum ('opening', 'purchase', 'sale', 'return', 'adjustment');
create type price_kind    as enum ('cost', 'sell');
create type price_source  as enum ('opening', 'purchase', 'manual');
create type paid_from     as enum ('drawer', 'outside');
create type count_status  as enum ('draft', 'confirmed');

-- People ------------------------------------------------------------------
create table users (
  id               uuid primary key default gen_random_uuid(),
  username         text not null unique,
  display_name     text not null,
  password_hash    text not null,                 -- argon2
  role             user_role not null default 'employee',
  active           boolean not null default true, -- deactivate, never delete
  -- permissions (the owner can always do everything)
  can_sell         boolean not null default true,
  can_daily_close  boolean not null default true,
  can_purchase     boolean not null default false,
  can_add_products boolean not null default false,
  can_return       boolean not null default false,
  can_stock_count  boolean not null default false,
  can_view_costs   boolean not null default false,
  created_at       timestamptz not null default now()
);

create table sessions (
  id         text primary key,                   -- SHA-256 of the cookie token
  user_id    uuid not null references users,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Catalog -----------------------------------------------------------------
create table suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  area       text,
  phone      text,
  notes      text,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table products (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  alt_name         text,                         -- optional second name (Arabic or English); search checks it too
  category         text,
  default_price    integer not null check (default_price >= 0),
  on_hand          integer not null default 0,   -- cache of stock_movements; may go below 0
  avg_cost         integer not null default 0,   -- weighted average
  last_cost        integer,                      -- last purchase/opening unit cost
  last_supplier_id uuid references suppliers,
  created_at       timestamptz not null default now()
);
create index products_name_idx on products (lower(name));

-- Shop barcodes (owner, 2026-12-23): the server gives every new product one EAN-13 in the in-store range:
-- "20" + the next number of shop_barcode_seq (10 digits) + check digit. No typed or supplier barcodes.
create sequence shop_barcode_seq;
create table product_barcodes (
  barcode    text primary key,                   -- one barcode belongs to one product only
  product_id uuid not null unique references products,  -- one barcode per product
  created_by uuid not null references users,
  created_at timestamptz not null default now()
);
create index product_barcodes_product_idx on product_barcodes (product_id);

create table price_history (                     -- append-only, one row per change
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references products,
  kind        price_kind not null,               -- cost | sell
  price       integer not null check (price >= 0),
  min_price   integer,                           -- old sell rows only; no longer written (no minimum price since 2026-12-23)
  supplier_id uuid references suppliers,         -- cost rows only
  source      price_source not null,             -- opening | purchase | manual
  source_id   uuid,                              -- purchase_line id for purchase rows
  reason      text,                              -- required for manual rows
  created_by  uuid not null references users,
  created_at  timestamptz not null default now()
);
create index price_history_product_idx on price_history (product_id, created_at);

-- Purchasing --------------------------------------------------------------
create table purchases (
  id          uuid primary key default gen_random_uuid(),
  number      serial unique,                     -- P-0001
  supplier_id uuid references suppliers,         -- null = "مش فاكر" (allowed for past-dated purchases only)
  purchased_on date not null,                    -- today, or a past date (stock already on the shelf); never future
  paid_from   paid_from not null,                -- drawer money counts in the daily close; past-dated = outside
  total       integer not null check (total >= 0),
  paid_now    integer not null,                  -- paid when buying; total − paid_now is owed to the supplier (آجل)
  due_on      date,                              -- optional day to pay the rest by; only when something is left
  note        text,
  created_by  uuid not null references users,
  created_at  timestamptz not null default now(),
  cancelled_at timestamptz,                      -- the owner may cancel; never edited or deleted
  cancelled_by uuid references users,
  check (paid_now >= 0 and paid_now <= total),
  check (due_on is null or paid_now < total)
);

create table purchase_lines (
  id          uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references purchases,
  product_id  uuid not null references products,
  qty         integer not null check (qty > 0),
  unit_cost   integer not null check (unit_cost >= 0),
  -- the product's cache just before (on_hand, avg_cost, last_cost, last_supplier_id, cost_changed), so a
  -- cancel puts it back exactly; and:
  sell_price_before integer                      -- the selling price before, when this line set a new one; null = unchanged
);

create table supplier_payments (                 -- paying off what we owe a supplier (owner only)
  id          uuid primary key,                  -- made on the device; same id = saved once
  supplier_id uuid not null references suppliers,
  amount      integer not null check (amount > 0),
  paid_on     date not null,
  paid_from   paid_from not null,                -- drawer payments count in that day's close
  note        text,
  created_by  uuid not null references users,
  created_at  timestamptz not null default now()
);
-- Supplier balance = Σ total of purchases not cancelled − Σ paid_now of all purchases − Σ payments.
-- Below 0 = a credit with the supplier (e.g. a paid purchase that was cancelled).

-- Sales -------------------------------------------------------------------
create table sales (
  id            uuid primary key,                -- made on the device; same id = same sale
  number        serial unique,                   -- S-0001, given when the server receives it
  total         integer not null check (total >= 0),
  cash_received integer not null check (cash_received >= 0),  -- cash only in v1
  created_by    uuid not null references users,
  created_at    timestamptz not null,            -- when it was sold (device time)
  received_at   timestamptz not null default now()  -- when the server got it
);

create table sale_lines (
  id                  uuid primary key,
  sale_id             uuid not null references sales,
  product_id          uuid not null references products,
  qty                 integer not null check (qty > 0),
  unit_price          integer not null check (unit_price >= 0),  -- the agreed price
  unit_cost           integer not null,          -- avg_cost snapshot, set by the server
  list_price          integer not null,          -- the selling price in force at the sale time, set by the server
  below_list_price    boolean not null default false,  -- unit_price < list_price: flag, never a block
  stock_went_negative boolean not null default false   -- flag, never a block
);

create table returns (
  id         uuid primary key default gen_random_uuid(),
  number     serial unique,                      -- R-0001
  sale_id    uuid not null references sales,
  reason     text not null,
  created_by uuid not null references users,
  created_at timestamptz not null default now()
);

create table return_lines (
  id           uuid primary key default gen_random_uuid(),
  return_id    uuid not null references returns,
  sale_line_id uuid not null references sale_lines,  -- total returned ≤ qty sold (checked in code)
  qty          integer not null check (qty > 0),
  resellable   boolean not null,                 -- false = damaged: no stock back, cost is a loss
  refund       integer not null check (refund >= 0),  -- cash out of the drawer
  unit_cost    integer not null                  -- copied from the sale line
);

-- Inventory control -------------------------------------------------------
create table stock_counts (
  id           uuid primary key default gen_random_uuid(),
  number       serial unique,                    -- C-0001
  status       count_status not null default 'draft',
  created_by   uuid not null references users,
  created_at   timestamptz not null default now(),
  confirmed_at timestamptz
);

create table stock_count_lines (
  id           uuid primary key default gen_random_uuid(),
  count_id     uuid not null references stock_counts,
  product_id   uuid not null references products,
  recorded_qty integer not null,                 -- on_hand when counted
  actual_qty   integer not null check (actual_qty >= 0),
  reason       text,                             -- required when they differ
  unique (count_id, product_id)
);

create table stock_movements (                   -- append-only stock ledger
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references products,
  type       movement_type not null,
  qty_delta  integer not null check (qty_delta <> 0),
  unit_cost  integer not null,                   -- cost of these pieces
  source_id  uuid,                               -- purchase_line / sale_line / return_line / stock_count_line id
  created_by uuid not null references users,
  created_at timestamptz not null default now()
);
create index stock_movements_product_idx on stock_movements (product_id, created_at);

-- Cash --------------------------------------------------------------------
create table daily_closes (
  id            uuid primary key default gen_random_uuid(),
  day           date not null unique,            -- Cairo day; one close per day
  opening_float integer not null,                -- = previous close's float_left
  cash_sales    integer not null,                -- snapshot of the day's numbers
  cash_refunds  integer not null,
  cash_out      integer not null,                -- drawer money paid out: paid_now of that day's drawer purchases
                                                 -- (cancelled ones too) + drawer supplier_payments of that day
  expected      integer not null,                -- opening_float + cash_sales − cash_refunds − cash_out
  counted       integer not null,
  reason        text,                            -- required when counted ≠ expected
  float_left    integer not null,                -- stays in the drawer for tomorrow
  closed_by     uuid not null references users,
  closed_at     timestamptz not null default now()
);

-- Owner alerts --------------------------------------------------------------
-- Alerts are read from: sale_lines flags, stock_count_lines differences, daily_closes differences.
-- This table only remembers which ones the owner marked as seen.
create table alert_reviews (
  id          uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('sale_line', 'stock_count_line', 'daily_close')),
  source_id   uuid not null,
  reviewed_by uuid not null references users,
  reviewed_at timestamptz not null default now(),
  unique (source_type, source_id)
);
```

What each operation writes (one transaction each):

| Operation | Rows written |
|---|---|
| Past-dated purchase (stock already on the shelf) | same as Purchase, with `purchased_on` in the past and paid from outside the drawer |
| Purchase | `purchases` (with `paid_now`, `due_on`) + `purchase_lines` + `stock_movements` (purchase) + `price_history` when the cost changed (and a sell row when the owner sets a new selling price on the line) + `products` cache (on_hand, avg_cost, last_cost, last_supplier_id, default_price) |
| Supplier payment | `supplier_payments` |
| Sale | `sales` + `sale_lines` (cost snapshot + flags) + `stock_movements` (sale, negative) + `products.on_hand` |
| Return | `returns` + `return_lines` + `stock_movements` (return) **only for resellable** pieces + `products.on_hand`; the refund is cash out of the drawer |
| Stock count confirm | `stock_counts.status` + `stock_movements` (adjustment) for each difference + `products.on_hand` |
| New product | `products` + `product_barcodes` (the next shop barcode) |
| Price edit | `products` prices + `price_history` (sell, source manual, reason) |
| Daily close | `daily_closes` |

**Search (block 02):** each device searches its own copy of the product list (instant, works offline). A product matches when the typed text is part of `name` or `alt_name` (case ignored; Arabic letters normalised: أ إ آ → ا, ة → ه, ى → ي) or equals its barcode exactly. Products carry only our own shop barcodes (printed as 50 × 30 mm stickers from the product page, the products list, or a purchase: one per piece bought). An unknown barcode is **not** looked up outside: it shows "مش متسجل", and a user who may add products can create it (also from the sell screen, straight into the cart).

Weighted average on purchase: `new_avg = (max(on_hand, 0) × avg_cost + qty × unit_cost) ÷ (max(on_hand, 0) + qty)`.

Not in v1: an `audit_log` table — every row already has `created_by`/`created_at`, and stock and prices have their own ledgers.

Costing: **weighted average** (formula above; sales copy `avg_cost` into `sale_lines.unit_cost`).

**Suppliers & price history:** every purchase has one supplier. What is already on the shelf when the app starts is entered as past-dated purchases (owner, 2026-12-23: no separate opening stock screen); reports count a purchase in the month of its `purchased_on`. A `price_history` row is added when a purchase line's unit cost differs from that product's last cost (with the supplier), and when the owner edits the selling price (with a reason). Product page shows the history (table + small chart), last price per supplier, and actual sold prices. Old sales and purchases keep their own prices.

**Sales are never blocked.** A price below the selling price in force (no minimum price; owner, 2026-12-23), or selling more than recorded stock, is allowed: the app warns, saves the sale, and flags it for the owner (`sale_lines.below_list_price`, `sale_lines.stock_went_negative`). Every sale below the price is flagged, however small the difference (owner, 2026-12-24); flagged sales show in the owner's alerts (block 05) and in the reports (block 06). Negative stock is fixed by the next stock count.

**Supplier credit (آجل, owner 2026-12-23):** the owner enters what was paid when buying and, if something is left, an optional day to pay it by; employees' purchases are always fully paid. The suppliers list shows each balance and what is overdue; "دفعنا له" records a payment from the drawer or from outside.

**Offline and sync:**
- Each device keeps a copy of the catalog, prices and stock (never costs) in localStorage.
- Every operation gets a UUID on the device and goes into a local queue; the server accepts each UUID once, so retries never double-count. As built (block 04b): only sales are queued, one localStorage key per sale (`malaz-outbox:<id>`), kept through logout; offline stock shown = the copy minus this device's unsent sales.
- When online, the queue is sent in order (oldest sale time first, one at a time, one sender across tabs). The server is the source of truth: it applies the movement, sets the cost snapshot, and sends back the updated stock. Each user's unsent sales are sent when that user is logged in; the owner sends a deactivated employee's (and, by hand, a refused one) under the seller's name (`soldBy`, owner only). A sale the server refuses stays on the device in red until retried or deleted by the owner.
- The service worker (vite-plugin-pwa) only keeps the app's own files (pages, code, fonts, scanner wasm, icons) and never touches `/api`; a new version waits for "حدّث". Fonts are self-hosted.
- Because sales are never blocked, two devices selling the last unit offline is not a conflict, just a flagged negative stock.
- v1 offline scope: **sell, search, scan, view stock**. Purchases, new products, returns and stock counts need a connection in v1 (they change costs or identities, which are harder to merge). Can be widened later.
- Login works offline on a device that has signed in before; the offline session lasts **12 hours** (owner: "some hours, mostly online") — configurable. As built: offline the app only continues a session the server checked within 12 hours (typing a password needs the net); past 12 hours offline it locks until the net is back (cart and unsent sales stay). A logout made offline is finished (`/api/logout`) at the next online start.

---

## 3. Build order

Each block ends with its acceptance gate from the design passing as automated tests, then your review.

| # | Block | Includes | Additions vs. design |
|---|---|---|---|
| 0 | **Setup** | Project skeleton, local Postgres (Docker), migrations, CI, design CSS from mockups, Arabic RTL shell (phone + PC) | Seed data = the December story (§4) |
| 1 | **Foundation & access** | Login, owner/employee homes, employee permissions, deactivate | — |
| 2 | **Product catalog** | Search, barcode scan (camera) + manual entry, product detail, create/match | **Price history** page (cost + selling price changes, supplier comparison) |
| 3 | **Purchasing** | Multi-line purchase, actual cost, stock + avg cost update | **Past-dated purchases** for stock already on the shelf (replaces an opening stock screen); **suppliers** list; supplier required ("مش فاكر" allowed on past-dated ones) |
| 4 | **Sales** | Cart, negotiated price (warn + flag below the selling price, never block), stock deduction | **Cash only**; **daily close** (expected cash in drawer); **offline selling + sync** |
| 5 | **Inventory control** | History, returns linked to sale, stock count, adjustments | Owner **alerts** (sales below the selling price, past stock, count and close differences) |
| 6 | **Reporting** | Monthly report, closing inventory, employee activity, Excel export | **Daily summary** for owner; **sales below the selling price** (who, how much below) |
| — | **🎯 Go live** | Server (VPS), domain, HTTPS, nightly backups; family starts using it (after blocks 5 and 6: owner, 2026-12-26) | Paper as backup for the first weeks |

Later (not in v1): see "Ideas for later" in `PROGRESS.md`.

---

## 4. Example story = test data (December 2026)

The mockups and the tests use the same story. Expected numbers are the acceptance gates.

Products: **Oral-B iO9** (price 1,200 → 1,250 on 10 Dec) · **Ugreen Tracker** (price 200) · **Braun Thermoscan 7** (price 850). Each gets a shop barcode (`20…`) when created; the supplier barcodes once used here are no longer stored.
Suppliers: **النيل للإلكترونيات** (العتبة) · **مخزن الهدى** (الموسكي). Users: owner, أحمد محمد (employee), محمد عمر (employee).

| Date | Event | Expected result |
|---|---|---|
| 1 Dec | Past-dated purchases (30 Nov) for what's on the shelf: Ugreen 35 × 120 (النيل), Braun 2 × 550 (مخزن الهدى); iO9 has 0 pieces, so no entry | 37 pieces, 5,300 at cost; not December spending |
| 3 Dec | Purchase P-0003 from النيل (P-0001/2 are the past-dated ones): iO9 5 × 950, Ugreen 10 × 120 | 5,950; stock iO9 5, Ugreen 45; iO9 avg cost 950; price_history iO9 first cost 950; none for Ugreen (same 120) |
| 5 Dec | Sale S-0001 by أحمد: iO9 2 × 1,100, cash 2,200 | stock iO9 3; cost snapshot 1,900; flagged: below the selling price 1,200 (no minimum price since 2026-12-23) |
| 5 Dec | Daily close: float 500 + 2,200 = 2,700 expected, 2,700 counted | difference 0; hand over 2,200, leave 500 |
| 8 Dec | Return R-0001 from S-0001: 1 iO9, resellable, refund 1,100 cash | stock iO9 4; cost reversed 950 |
| 10 Dec | Owner raises iO9 price 1,200 → 1,250 (reason: purchase cost rose) | price_history row; old sale keeps 1,100 |
| 15 Dec | Stock count C-0001: Ugreen 45 → 44 (missing) | adjustment −1, loss 120 at cost |
| 31 Dec | Monthly report | gross sales 2,200 · returns 1,100 · net 1,100 · COGS 950 · gross profit 150 · purchases 5,950 · count loss 120 (separate) · closing 50 pieces / 10,180 at cost / 15,500 at selling price |

---

## 5. Decisions (2026-12-20)

- Build vs buy: **custom build** (Odoo Standard too expensive; Odoo free plan too limited).
- Stack as in §1; repo `BaZom/MalazStore`; one branch per block → PR → owner reviews and merges.
- Payments: **cash only** in v1.
- **No sale is ever blocked**: warn + flag for the owner instead.
- **Offline**: works in the browser (service worker + localStorage); v1 scope in §2; offline login lasts 12 hours.
- **Suppliers** required on every purchase; **price history** kept for cost and selling price.
- Schema choices (owner, 2026-12-20): ~~a product can have several barcodes~~ replaced 2026-12-23 by **one shop barcode per product, made by the app**; one barcode never points to two products; **refunds come out of the drawer**; negative stock counts as 0 in the average-cost formula; receipt numbers **may skip**; **no separate activity log**; the owner can **mark alerts as seen**.
- Search (owner, 2026-12-20): Arabic letter variants count as the same; products get an optional **second name**; **no outside barcode lookup**.
- The family pays for the server; hosting is set up at go-live.
- Brand: **Direction 1 — Friendly neighbour (الدكان الطيب)**: Tomato / Aubergine / Sun / Peach, Marhey + Readex Pro, Egyptian Arabic voice (`mockups/01-brand-directions.html`).

Open questions live in `PROGRESS.md`.
