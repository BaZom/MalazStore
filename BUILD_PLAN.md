# Malaz Store — Build Plan (draft for review)

Custom web app for one family shop. Arabic-first (RTL), works in phone and PC browsers.
Follows `docs/design/Malaz_Store_Workflow_Designs.html` (original design, 6 blocks). Claude builds; owner of the project reviews every block.

---

## 1. Tech stack (agreed 2026-12-20)

| Part | Choice | Why |
|---|---|---|
| Language | **TypeScript** everywhere | One language for app, server and shared rules |
| App (phone + PC) | **React + Vite** | Simple, fast, easier offline than a server-rendered framework |
| Styling | **Plain CSS** ported from `mockups/assets/malaz.css` | The approved design is already written |
| Offline | **vite-plugin-pwa** (service worker) + **Dexie** (IndexedDB: local data + sync queue) | Works offline in the browser; "Add to Home Screen" optional |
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

## 2. Core data model

**Rule: stock is never edited directly. Every change is a new row in `stock_movements`.**

```
users            id, username, password_hash, display_name, role (owner|employee), active
user_permissions user_id, can_sell, can_purchase, can_add_products, can_view_costs, can_return

products         id, name, category, default_price, min_price, created_at
product_barcodes barcode (UNIQUE), product_id          -- exact barcode can never duplicate
product_stock    product_id, on_hand, avg_cost         -- cached; updated in the same transaction as the movement

suppliers        id, name, area?, phone?, notes?, active          -- the shop/trader we buy from
purchases        id, supplier_id (required), created_by, created_at, total, idempotency_key (UNIQUE)
purchase_lines   purchase_id, product_id, qty, unit_cost

sales            id, created_by, created_at, total, payment_method, idempotency_key (UNIQUE)
sale_lines       sale_id, product_id, qty, unit_price, unit_cost_snapshot   -- immutable

returns          id, sale_id, created_by, created_at, reason
return_lines     return_id, sale_line_id, qty, resellable, refund_amount, unit_cost_snapshot

stock_counts     id, created_by, created_at, status
stock_count_lines count_id, product_id, recorded_qty, actual_qty, reason

price_history    id, product_id, kind (cost|sell), price, min_price?, supplier_id?, source (opening|purchase|manual),
                 ref_id?, reason?, created_by, created_at      -- append-only; one row per change

stock_movements  id, product_id, qty_delta, type (opening|purchase|sale|return|damage|adjustment),
                 ref_table, ref_id, unit_cost, created_by, created_at        -- append-only ledger
audit_log        id, user_id, action, entity, entity_id, details, created_at
```

Costing: **weighted average** (`avg_cost` recalculated on each purchase; sales snapshot it).

**Suppliers & price history:** every purchase has one supplier. Opening stock records each product's last supplier and cost from the notebook. A `price_history` row is added when a purchase line's unit cost differs from that product's last cost (with the supplier), and when the owner edits the selling/min price (with a reason). Product page shows the history (table + small chart), last price per supplier, and actual sold prices. Old sales and purchases keep their own prices.
**Sales are never blocked.** A price below the floor, or selling more than recorded stock, is allowed: the app warns, saves the sale, and flags it for the owner (`flags` on the sale line: `below_min_price`, `stock_went_negative`). Negative stock is fixed by the next stock count.

**Offline and sync:**
- Each device keeps a copy of the catalog, prices and stock in IndexedDB.
- Every operation gets a UUID on the device and goes into a local queue; the server accepts each UUID once, so retries never double-count.
- When online, the queue is sent in order. The server is the source of truth: it applies the movement, sets the cost snapshot, and sends back the updated stock.
- Because sales are never blocked, two devices selling the last unit offline is not a conflict, just a flagged negative stock.
- v1 offline scope: **sell, search, scan, view stock**. Purchases, new products, returns and stock counts need a connection in v1 (they change costs or identities, which are harder to merge). Can be widened later.
- Login works offline on a device that has signed in before; the offline session lasts **12 hours** (owner: "some hours, mostly online") — configurable.

---

## 3. Build order

Each block ends with its acceptance gate from the design passing as automated tests, then your review.

| # | Block | Includes | Additions vs. design |
|---|---|---|---|
| 0 | **Setup** | Repo, DB, migrations, deploy to VPS, backups, Arabic RTL shell, phone + PC layout | Seed data = the design's example scenario |
| 1 | **Foundation & access** | Login, owner/employee homes, employee permissions, deactivate | — |
| 2 | **Product catalog** | Search, barcode scan (camera) + manual entry, product detail, create/match | **Price history** page (cost + selling price changes, supplier comparison) |
| 3 | **Purchasing** | Multi-line purchase, actual cost, stock + avg cost update | **Opening stock entry** (from the paper records, incl. last supplier); **suppliers** list; supplier required on each purchase |
| 4 | **Sales** | Cart, negotiated price (warn + flag below floor, never block), stock deduction | **Cash only**; **daily close** (expected cash in drawer); **offline selling + sync** |
| — | **🎯 Go live** | Family starts using it for real after block 4 | Paper as backup for the first weeks |
| 5 | **Inventory control** | History, returns linked to sale, stock count, adjustments | — |
| 6 | **Reporting** | Monthly report, closing inventory, employee activity, Excel export | **Daily summary** for owner |

Later (not in v1): card / wallet payments, customer/supplier credit (آجل), receipts (print/WhatsApp), warranty tracking, expenses / net profit, offline purchases/returns/stock counts.

---

## 4. Fixes to the design before building

- State opening costs in the scenario: **Ugreen 35 units @ 120**, **Braun 2 units @ 550** (needed for 10,180 / 120 in block 06).
- Correct Arabic plurals (قطعة / قطعتان / قطع) and "عملية واحدة".
- Use a valid EAN-13 example barcode (`4210201437962` has wrong check digit; should end in `3`).
- Add currency label to the report KPI tiles.
- Add a desktop layout per block (side navigation, tables).

---

## 5. Decisions

Made (2026-12-20):
- Payments: **cash only** in v1.
- **No sale is ever blocked**: warn + flag for the owner instead.
- **Offline support** required (see section 2 for v1 scope).
- The family pays for the server.
- Brand: **Direction 1 — Friendly neighbour (الدكان الطيب)**: Tomato / Aubergine / Sun / Peach, Marhey + Readex Pro, Egyptian Arabic voice (see `mockups/01-brand-directions.html`).

Still open:
1. Domain name (e.g. malazstore.com / .eg).

