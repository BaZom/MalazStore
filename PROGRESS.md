# Progress

Decisions and the data model live in `BUILD_PLAN.md`. This file tracks status only.

## Done
- 2026-12-20 — Design approved: 26 HTML mockup pages in `mockups/` (Direction 1 "Friendly neighbour"), incl. suppliers and price history.
- 2026-12-20 — Stack agreed; build rules in `CLAUDE.md`.
- 2026-12-20 — Repo pushed to `github.com/BaZom/MalazStore` (`main`: plan, rules, mockups).
- 2026-12-20 — Cleanup: removed duplicate design PDF, tidied mockup CSS, plan updated (story/test data, daily close, flags, permissions).

- 2026-12-20 — Block 00 setup (branch `feature/block-00-setup`): project skeleton, Docker Postgres, first migration (users, suppliers, products, product_barcodes), design CSS + RTL shell (phone + PC), December base data seed, money + plural helpers, CI. 12 tests pass.
- 2026-12-22 — Block 01 foundation & access built (branch `feature/block-01-access`), **waiting for owner review**: login/logout with sessions (30 days, renewed on use), 5-wrong-tries pause, owner and employee homes (quick actions only), employees page (add, permissions, reset password, deactivate/reactivate), "more" page with logout, server-side permission checks, cost-hiding helper, owner password reset command. 23 tests pass.
- 2026-12-23 — Block 02 product catalog built (branch `feature/block-02-catalog`), **waiting for owner review**: `price_history` table (migration 0002) + opening selling price per seed product; products list with instant search (name, second name, any barcode; Arabic letter normalising), product page (prices, barcodes: add / owner removes, latest price changes for the owner), new / edit product (similar-name warning, barcode already used refused, category list + "تصنيف جديد…"), scan screen (camera on iPhone + Android, manual entry, unknown barcode → new product or add to an existing one), owner's price history page (selling + cost changes tables, chart, "غيّر سعر البيع" with a reason), `npm run dev:phone` (https for phone cameras). 30 tests pass.

## Next
- Block 00 reviewed and pushed by the owner (2026-12-22); PR to merge.
- **Block 01 — foundation & access** on `feature/block-01-access` (branched from `feature/block-00-setup`).
  Scope (mockups: login, home-owner, home-employee, employees, more): login/logout with sessions, owner vs employee home, owner creates employees and sets permissions, deactivate (keeps history), server-side permission checks. Done when: tests prove login, wrong password, deactivated user refused, employee cannot reach owner-only API or see costs.
  Work plan: a sub-agent builds it from a narrow brief; the main session reviews.
  Built; waiting for the owner's review and PR.
- **Block 02 — product catalog** on `feature/block-02-catalog` (branched from `feature/block-01-access` at `2787bbf`, before block 01's review, on the owner's request).
  Scope (mockups: products, scan, product, product-new, product-history): product list + search (name, second name, barcode; Arabic letter normalising), camera scan + manual entry, product page, create / edit product, match an unknown barcode (new product or add to an existing one), several barcodes per product, owner's selling-price change with a reason → `price_history`, price history page. Done when: tests prove search matches (incl. Arabic variants and every barcode), a barcode can't belong to two products, a price change adds a history row and keeps the old one, employees never get cost fields.
  Questions answered (see "Block 02 decisions"); a sub-agent builds it; the main session reviews.
  Built; waiting for the owner's review and PR. Some edge cases were decided conservatively: see "Block 02: decisions I made — please confirm".

- **Block 03 — purchasing** on `feature/block-03-purchasing` (branched from `feature/block-02-catalog` at `8250cd2`, blocks 01–02 not yet reviewed, on the owner's request).
  Scope (mockups: purchase, purchase-done, opening-stock, suppliers): `purchases`, `purchase_lines`, `stock_movements` (+ enums); opening stock from the notebook; multi-line purchase with supplier, real cost, stock + weighted average cost, cost `price_history`; suppliers list; fill in block 02's deferred stock/supplier parts. Done when (December story): opening 1 Dec = 37 pieces, 5,300 at cost; P-0001 3 Dec = 5,950, stock iO9 5 / Ugreen 45, iO9 avg cost 950, price_history iO9 850 → 950 and none for Ugreen; a double-tapped confirm saves once; employees never get costs.
  Questions answered except 9 (see "Block 03 decisions"); then a sub-agent builds it; the main session reviews.

## Block 01 decisions (owner, 2026-12-22)
1. Stay logged in online: 30 days, renewed on each use, until logout. (Offline login: 12 hours, from BUILD_PLAN.)
2. Forgotten password: the owner resets an employee's password; the owner's own is reset by a server command.
3. Wrong passwords: a 5-minute pause after 5 wrong tries for that username.
4. Deactivated while logged in: logged out at their next action.
5. One owner account only in v1.
6. Home pages: quick actions only for now; sales, drawer and profit cards arrive with blocks 04–06 (no fake zeros).
7. Password rule: at least 8 characters, nothing else.

## Block 02 decisions (owner, 2026-12-23)
1. Phones: both iPhone and Android → camera scanning must work on both (iPhone needs a small library). No USB scanner yet; the manual field covers one later.
2. Camera testing over Wi-Fi: a self-signed HTTPS certificate in dev is OK.
3. Products are added by the owner and by employees with "يضيف منتجات"; those employees may also edit name, second name, category and barcodes. Prices: owner only.
4. Prices change only through the price form with a reason (owner); the edit screen changes everything except prices. "سبب تاني" opens a text box.
5. Required: name, selling price, min price. Min price ≤ selling price; selling price above 0.
6. Category: list of existing ones + "تصنيف جديد…"; no sub-type line (the second name can carry it).
7. Removing a barcode: owner only.
8. "Similar product" warning: same name after normalising (case, Arabic letters, spaces); "اعمل منتج مختلف" continues.
9. Products are never deleted or hidden in v1.
10. Employees see name, barcodes, selling price, **min price** and stock; never purchase price/cost, supplier or price history.
11. (Not answered; follows the block 01 home rule) stock, supplier, last operations and sold prices are added with blocks 03–05, no fake zeros.
12. Open: rough number of products (doesn't block the build).

## Block 03 decisions (owner, 2026-12-23) — all as suggested except 9, still open
1. Opening stock: owner only, once per product; the screen lists products without an opening yet. Correcting a wrong opening: owner may redo it while that product has no purchase or sale yet (written as a correction, old entry kept).
2. Opening with 0 pieces (iO9): saves last cost + supplier (cost history row, avg cost = that cost), no stock movement.
3. Opening rows with pieces need a cost; supplier may be "مش فاكر" (no supplier).
4. Saved purchase can't be edited. Owner can cancel it while none of its products was sold or bought since (stock and average cost go back exactly; the purchase stays, marked cancelled); then enter it again.
5. Employee with "شراء" but without "يشوف أسعار الشراء": types the cost paid, but sees no previous cost, last supplier, average cost or +% note; done page shows quantities, total paid only.
6. Adding a supplier or product from inside the purchase screen opens a small form on the same screen (lines kept). New supplier by name: anyone who may purchase. New product: needs "يضيف منتجات". Full supplier management stays owner only.
7. "الفلوس اتدفعت منين؟": anyone who purchases may pick either; default "من برا الدرج" as in the mockup.
8. Purchase date is always now; old paper purchases go into the opening stock instead.
9. (Open — owner asked what opening stock is; re-asked) Same product added twice to one purchase: goes to its existing line.
10. Unit cost 0 allowed (free sample) with a warning. Average cost rounded to whole piasters.
11. Low stock ("قليل"): one shop-wide number, 3 pieces or fewer; per-product limits later.
12. Suppliers: name required (area, phone, notes optional); same name after normalising refused; owner can deactivate (hidden from new purchases, history kept); never deleted.
13. New cost at or above the product's min/selling price: warning on the purchase (owner) and a "غيّر سعر البيع" link on the done page.
14. Owner home: stock card (pieces + value at cost) and last-operations card arrive now, since the data exists.

## Block 02: decisions I made — please confirm
1. Employees given "يشوف أسعار الشراء والمكسب" also get cost fields and the last supplier (the block 01 cost rule, now covering the supplier too). The price history is the owner's only, whatever the permissions.
2. "Similar product" compares the new name with existing names **and** second names; it also warns when an edit renames a product to an existing name.
3. A barcode is any digits / English letters / symbols without spaces, up to 64 characters; Arabic digits are turned into 0-9. Adding a barcode the product already has does nothing (no error).
4. Saving a price change with the same selling and minimum price as now is refused ("ده نفس السعر الحالي").
5. A new product's first selling price goes into the history as "منتج جديد", by whoever created it. Seed products' first price is dated 1 Dec, "أول سعر على السيستم".
6. Products list "التكلفة" (owner): average cost when there is one, else the last purchase price, else "—".
7. The new-product form has one barcode field and no scan button (going to the scanner would lose what was typed); scanning an unknown barcode → "منتج جديد" fills it in instead. The edit form has no barcode or price fields (barcodes on the product page, prices on the history page).
8. Scanner reads EAN-13, EAN-8, UPC-A, UPC-E and Code 128. After it reads one, the camera stops until "امسح تاني".
9. Limits: product name and second name 120 characters, category 60, price-change reason 200.
10. Sub-screens (scan, product, new, edit, history) have the back arrow from the mockups in the top bar.

## Notes for later blocks
- Block 02 (done): products can have several barcodes. Mockups show one barcode field: add "add another barcode" on the product page, and when a scanned barcode is unknown offer "new product" or "add to an existing product". Search rules in `BUILD_PLAN.md` §2 (second name, Arabic letter normalising, no outside lookup).

## Notes from block 02
- **Scanning library:** `barcode-detector` 3.2.6 (a ponyfill of the browser's BarcodeDetector, using ZXing-C++ as WebAssembly, `zxing-wasm` 3.1.9). Android Chrome uses its own built-in BarcodeDetector; iPhone Safari (no built-in one) uses the library. Its `.wasm` (~960 KB, ~420 KB gzipped) is served by our app, not the library's default CDN, and only loads on the scan screen when needed. Block 04: add it to the offline cache.
- **Phone camera in dev:** `npm run dev:phone` (https, self-signed certificate via `@vitejs/plugin-basic-ssl`, kept in `node_modules/.vite`). README has the steps. The camera itself was not tested on a real phone yet — please try it on an iPhone and an Android phone.
- The dev database was not re-seeded (it already has users, so the seed refuses): its products have no opening price row, so their history starts with the first change. A fresh database + `npm run db:seed` gets the 1 Dec rows.
- Waiting for later blocks (no fake numbers, owner decision 11): stock column, stock filter chips (متوفر / قليل / خلصان) and "N قطعة في المحل" on the products list; supplier column and "اشتريناه منين؟"; product page stock badge, "آخر العمليات" and the "عايز تعمل إيه؟" card (اشتري منه / بيع); "اشتري منه" and the stock badge on the scan screen; on the history page: cost line in the chart, sold prices, supplier comparison, profit per piece, stock.
- The product list is fetched from the server on each visit; the device copy for offline search comes with block 04.
- Search and similar-name rules live in `src/shared/products.ts` (`normalizeText`, `matchesSearch`), used by both server and app.
- An unknown barcode answers 404 and a refused barcode / similar name 409; browsers print those as red "Failed to load resource" lines in the console. Expected, not a bug.

## Notes from block 01
- Owner forgot their password: on the server run `npm run user:reset-password -- owner` (asks twice, hidden). Employees' passwords are reset by the owner on the employees page. Either way, that account is logged out everywhere.
- Offline login (12 hours) is not built yet: it comes with block 04's offline work.
- Wrong-password counter is kept in the server's memory (one server; a restart only ends pauses early).
- Later blocks: protect routes with `requirePermission('purchase')` etc. (`src/server/auth.ts`), and pass product/report rows through `hideCosts` (`src/server/costs.ts`); add new cost fields to `COST_FIELDS`.
- Employees page has no "last login" line yet (the mockup shows one); it needs a column — ask the owner if wanted.
- Session cookie is `Secure` only when `NODE_ENV=production` (needs HTTPS at go-live).

## Notes from block 00
- Each block adds its own tables by migration; the full target schema stays in `BUILD_PLAN.md` §2.
- Seed = the shop on 1 Dec (users, suppliers, products, barcodes). Stock, purchases and sales come from each block's tests.
- Fonts load from Google for now; self-host them in block 04 for offline.
- Node 26 runs the TypeScript server directly (no build step for the server).
- `npm audit`: 4 moderate warnings, all inside drizzle-kit's dev tooling (old esbuild); not shipped to the app.

## Open questions (waiting for the owner)
1. Repo is public — fine for now (owner, 2026-12-20); revisit before go-live.
2. Domain name — needed at go-live.

## Ideas for later (not in v1)
- Card / wallet payments, customer & supplier credit (آجل), receipts (print/WhatsApp), warranty tracking, expenses / net profit, offline purchases/returns/stock counts.
