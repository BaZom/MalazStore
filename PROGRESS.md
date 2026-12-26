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
- 2026-12-23 — Block 03 purchasing built (branch `feature/block-03-purchasing`), **waiting for owner review**: migration 0003 (`purchases`, `purchase_lines`, `stock_movements`, enums `movement_type` / `paid_from`), opening stock from the notebook (owner, with correction), multi-line purchase (supplier required, real cost, weighted average, cost history only when the cost changed, a double tap saves once), done page, owner cancel, suppliers page (add / edit / deactivate, compare prices), inline new supplier / new product, and block 02's stock parts (stock chips and column, last supplier, product stock + last operations + "اشتري منه" + "اشتريناه منين؟", scan "اشتري منه", history cost line + supplier comparison), owner home stock card + last operations. 41 tests pass.
- 2026-12-23 — Block 03 reworked after the owner's review (same branch), **waiting for owner review**: opening stock screen removed; past-dated purchases instead (migration 0004: `purchases.purchased_on`, nullable `supplier_id`; "اشترينا إمتى؟", "مش فاكر" and paid from outside for past dates only, month totals by purchase date); "منتج جديد" beside the purchase search + "مش لاقيينه. منتج جديد؟ ضيفه"; purchase, new-product and price-change forms kept on the device (`src/client/draft.ts`) until saved or "امسح", cleared on logout; "تاريخ الأسعار" button on the product page and a link on each products-list row (owner). 43 tests pass.
- 2026-12-23 — Block 04a online sales + daily close built (branch `feature/block-04-sales`), **waiting for owner review**: migration 0005 (`sales`, `sale_lines` with `min_price` + `on_hand_before`, `daily_closes`); sell screen (cart kept on the device, price per line with the normal / minimum price, warnings below the minimum and past stock but never blocked, cash received with quick amounts, change, "ناقص" blocks the button), sale done page, a sale sent twice saves once, stock movement per line with the server's cost snapshot; daily close (opening float — asked on the very first close —, cash sales, drawer-paid purchases, expected, optional banknote count, reason on a difference, float left, hand over; never edited, one per day, not before the latest close); owner home: today's sales, expected in the drawer, sales in the last operations; employee home: my sales today; "بيع" on the product page; S-numbers in the product's movements. 55 tests pass.
- 2026-12-23 — Owner adjustments built (same branch `feature/block-04-sales`, items 1–16 and 18 below), **waiting for owner review**: migration 0006 (`shop_barcode_seq`, one barcode per product, `purchases.paid_now` + `due_on`, `supplier_payments`, `purchase_lines.sell_price_before`, `products.min_price` dropped, `sale_lines.min_price` / `below_min_price` → `list_price` / `below_list_price` back-filled from the price history). Shop barcodes (EAN-13 `20…`, made by the server with the product; no typed barcodes; unknown code → "مش متسجل" + "منتج جديد" or "قول لصاحب المحل يضيفه"); sticker print page (`/products/stickers`, our own SVG bars, copies per product, print shows only the labels) from the product page and the products list; supplier credit (owner: "دفعنا كام" + due day on the purchase, balance / overdue on the suppliers list, paid / rest / due per purchase, payments list and "دفعنا له"; the daily close counts drawer money paid at the purchase, cancelled included, and drawer payments on their day); a new selling price on a purchase line whose cost changed (price history row; a cancel restores it with a new row); no minimum price anywhere (sales flagged below the selling price in force at the sale time); "منتج جديد" on the sell screen goes into the cart. 69 tests pass.

- 2026-12-26 — Block 04b offline selling + sync built (branch `feature/block-04b-offline`), **waiting for owner review**: service worker (vite-plugin-pwa, prompt to update, never touches `/api`), self-hosted fonts and app icons; device copy of the products without costs, unsent sales one key per sale, session snapshot (12-hour offline rule, lock after 12 hours offline), logout made offline finished at the next online start; sync (oldest first, one at a time, one sender across tabs, 30 s / 60 s timers, back online, back to the app); online/offline chip, banner, "حدّث" banner, "محتاجة نت" on online-only pages; offline sell / sale page / products / product / scan, unsent sales on home (refused in red: try again, owner sends under the seller's name or deletes), 24-hour warning, daily close sends first; server: owner-only `soldBy` on `POST /api/sales`. 75 tests pass.
- 2026-12-26 — Block 05 part A, returns (branch `feature/block-05-inventory`), **waiting for owner review**: migration 0007 (`returns` with `refund_from` (the `paid_from` enum) + `total` + `note`, `return_lines`); return screen `/returns/new` (mockups/return.html): find the sale by scanning the receipt's Code 128, typing the S-number, or a product's recent sales; pieces per line with steppers (never more than is left), resellable / damaged per line, reason (+ "سبب تاني"), refund = price paid; money from the drawer, "الفلوس طلعت منين؟" when the drawer holds less, "من برا الدرج" only when today is closed; 14-day warning; done view with R-number, "بيعة جديدة" for an exchange; "مرتجع" button on the sale page and on the history placeholder. Server: repeat-safe `POST /api/returns`, sale lines locked against over-returning, resellable pieces back into stock and the average cost at the sale line's cost, damaged = no movement (loss = `damagedCost`, owner only); drawer refunds lower that day's expected cash and count as a day that moved cash; R-numbers in the product's movements. 83 tests pass.
- 2026-12-26 — Block 05 part B, stock count + operations log + owner alerts (branch `feature/block-05-inventory`), **waiting for owner review**: migration 0008 (`count_status` draft / confirmed / cancelled, `stock_counts` with a version, `stock_count_lines` with the system number when counted + who / when, `alert_reviews` keyed by alert kind + source). Count page `/stock-count` (mockups/stock-count.html: every product with its system number, search / scan, counted number saved per product, reason per difference, summary), review `/stock-count/review` (mockups/stock-count-review.html; owner confirms or cancels; late offline sales warned), a saved count `/stock-count/<id>`; operations log `/history` (mockups/history.html: sales, purchases with cancelled marked, returns, confirmed counts; search by number or product, person / supplier (owner), month, type chips, 30 per page; employees: their own, no costs); owner alerts `/alerts` (mockups/alerts.html: 8 kinds, "تمام، شفته" / "شفت الكل", archive tab); owner home: returns in the last operations, "كل العمليات", "محتاج انتباهك" (today not closed, unseen alerts, low stock); product page: count adjustments as "تعديل جرد C-…". 90 tests pass.
  Built: `src/server/stock-counts.ts`, `history.ts`, `alerts.ts`; `src/shared/stock-counts.ts`, `history.ts`, `alerts.ts`; `src/client/pages/StockCount.tsx`, `History.tsx`, `Alerts.tsx`; gate test `tests/inventory.test.ts` (C-0001: Ugreen 45 counted 44 → one adjustment −1 at 120, stock 44, average cost 120, loss 120).
- 2026-12-26 — Parked sales on the sell page (branch `feature/block-05-inventory`), **waiting for owner review**: "ركّن البيعة" under the cart (optional name) parks the cart on this device and starts a blank one; "بيعات مركونة" at the top of the page with "من 10 دقايق · 3 قطع · 1,380 ج.م.", "كمّل" (a cart with lines is parked first, with a notice) and "امسح" (confirm). Nothing is held from stock. Kept in localStorage `malaz-draft:parked-sales:<userId>` (`src/client/parked.ts`); older than today (Cairo) deleted when the page opens; logout asks first when there are any. `tests/parked.test.ts` (label, Cairo day, plurals).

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
  Scope (mockups: purchase, purchase-done, suppliers): `purchases`, `purchase_lines`, `stock_movements` (+ enums); multi-line purchase with supplier, real cost, stock + weighted average cost, cost `price_history`; past-dated purchases for stock already on the shelf; suppliers list; fill in block 02's deferred stock/supplier parts. Done when (December story, after the rework): past-dated purchases 30 Nov = 37 pieces, 5,300 at cost, not December spending; P-0003 3 Dec = 5,950, stock iO9 5 / Ugreen 45, iO9 avg cost 950, iO9's first cost row 950 and none for Ugreen; a double-tapped confirm saves once; employees never get costs.
  Questions answered (see "Block 03 decisions" and "Block 03 rework"); a sub-agent builds it; the main session reviews.
  Built, reviewed by the owner, reworked; waiting for the owner's second review and PR. Edge cases decided conservatively: see "Block 03: decisions I made — please confirm".

- **Block 04 — sales** on `feature/block-04-sales` (branched from `feature/block-03-purchasing` at `f5c8cdd`, blocks 01–03 not yet reviewed, on the owner's request).
  Scope (mockups: sell, sale-done, daily-close; the shell's online/offline chip and banner): migration 0005 (`sales`, `sale_lines`, `daily_closes`), cart with an agreed price per line (warn + flag below the minimum and past stock, never block), stock movements per sale line with the server's cost snapshot, the daily close (expected cash = opening float + cash sales − refunds − drawer-paid purchases), offline selling + sync (service worker, device copy, queue, 12-hour offline login, self-hosted fonts, cached scanner wasm). Not here: returns, alerts, history (block 05), reports (block 06).
  Done when (December story): S-0001 by أحمد, iO9 2 × 1,100, cash 2,200 → iO9 stock 3, cost snapshot 1,900, no flags, iO9 price still 1,200; close on 5 Dec: 500 + 2,200 = 2,700 expected, 2,700 counted → difference 0, hand over 2,200, leave 500; a sale sent twice saves once; below-minimum and past-stock sales are saved and flagged; two sales of the last piece at once are both saved (stock −1, no lost update); employees never get costs.
  Proposed split: **04a** online sales + daily close (all money logic and the tests), then **04b** offline + sync (needs `vite-plugin-pwa`, `workbox-window`, `dexie`, as BUILD_PLAN §1 says). The sale id and sale time are sent by the device from 04a, so 04b doesn't change the API.
  Doc conflicts found: the original design says "out-of-stock items are disabled" / "concurrent oversell prevented" — BUILD_PLAN (sales never blocked) wins; BUILD_PLAN §1 says hosting at block 04, §3/§5 say at go-live; Zod is listed but not used (requests are checked by hand in `src/server/body.ts`).
  Planned by a read-only sub-agent; the owner agreed to every recommendation (see "Block 04 decisions"), including the split. **04a** is built first by a sub-agent; the main session reviews.
  **04a built**, waiting for the owner's review: edge cases decided conservatively, see "Block 04a: decisions I made — please confirm". **04b** (offline + sync) is next on the same branch after the review.
  **Owner adjustments** (items 1–16, 18) built on the same branch after 04a, waiting for the owner's review: see "Owner adjustments: decisions I made — please confirm". Item 17 (a day nobody closed) is still open; the close's day selection is unchanged. `BUILD_PLAN.md` brought in line on 2026-12-24 (owner: yes): shop barcodes, supplier credit (`paid_now`, `due_on`, `cancelled_at`, `supplier_payments`, balance, `cash_out`), below-price flags in alerts and reports.
- **Block 04b — offline selling + sync** on `feature/block-04b-offline` (from `feature/block-04-sales` after the owner pushed it). Owner decisions: "Block 04b decisions" below.
  **Built**, waiting for the owner's review and PR: edge cases decided conservatively, see "Block 04b: decisions I made — please confirm"; go-live notes in "Notes from block 04b". Next after the review: **go live** (server, domain, HTTPS, backups), then block 05.
- **Block 05 — inventory control** on `feature/block-05-inventory`: receipts, part A (returns) and part B (stock count, operations log, owner alerts) **built**, waiting for the owner's review and PR. Decisions: "Block 05 decisions" (built as recommended), "Returns: decisions I made" and "Stock count, log and alerts: decisions I made — please confirm". Next: block 06 (reports), then go live.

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

## Block 03 rework (owner review, 2026-12-23) — replaces decisions 1–3 and 8 below
1. No opening stock screen. What's on the shelf is entered as a **purchase with a past date** (it was a purchase anyway). Date: today by default, any past date, never future. Reports count a purchase in the month of its date. Average cost follows the order purchases are entered.
2. Past-dated purchases may use supplier "مش فاكر" (no supplier) and are always paid "من برا الدرج". Today's purchases still need a real supplier.
3. Products with 0 pieces on the shelf (like iO9) need no entry; their price history starts with the first real purchase.
4. Purchase screen: a visible "منتج جديد" button beside the search; when a search finds nothing: "مش لاقيينه. منتج جديد؟ ضيفه" with the typed name filled in.
5. The purchase being entered is kept on the device (lines, supplier, payment, date) across navigating away, Back, reload and phone lock; cleared only on save or "امسح". Same for the new-product and price-change forms.
6. Price history must be reachable from the product page itself: a visible "تاريخ الأسعار" button by "تعديل" (owner), plus a link on each products-list row (owner).

## Block 03 decisions (owner, 2026-12-23) — all as suggested (1–3 and 8 replaced by the rework above)
1. *(Replaced by rework 1–3.)* Opening stock: owner only, once per product; the screen lists products without an opening yet. Correcting a wrong opening: owner may redo it while that product has no purchase or sale yet (written as a correction, old entry kept).
2. *(Replaced by rework 3.)* Opening with 0 pieces (iO9): saves last cost + supplier (cost history row, avg cost = that cost), no stock movement.
3. *(Replaced by rework 2.)* Opening rows with pieces need a cost; supplier may be "مش فاكر" (no supplier).
4. Saved purchase can't be edited. Owner can cancel it while none of its products was sold or bought since (stock and average cost go back exactly; the purchase stays, marked cancelled); then enter it again.
5. Employee with "شراء" but without "يشوف أسعار الشراء": types the cost paid, but sees no previous cost, last supplier, average cost or +% note; done page shows quantities, total paid only.
6. Adding a supplier or product from inside the purchase screen opens a small form on the same screen (lines kept). New supplier by name: anyone who may purchase. New product: needs "يضيف منتجات". Full supplier management stays owner only.
7. "الفلوس اتدفعت منين؟": anyone who purchases may pick either; default "من برا الدرج" as in the mockup.
8. *(Replaced by rework 1.)* Purchase date is always now; old paper purchases go into the opening stock instead.
9. Same product added twice to one purchase: goes to its existing line.
10. Unit cost 0 allowed (free sample) with a warning. Average cost rounded to whole piasters.
11. Low stock ("قليل"): one shop-wide number, 3 pieces or fewer; per-product limits later.
12. Suppliers: name required (area, phone, notes optional); same name after normalising refused; owner can deactivate (hidden from new purchases, history kept); never deleted.
13. New cost at or above the product's min/selling price: warning on the purchase (owner) and a "غيّر سعر البيع" link on the done page.
14. Owner home: stock card (pieces + value at cost) and last-operations card arrive now, since the data exists.

## Returns: decisions I made — please confirm
1. A return's time is the server's (returns need the net), so it always counts on today's Cairo day; the "today closed" rule checks today's close. A drawer refund takes the same lock as the daily close, so a close and a refund never miss each other.
2. `refund_from` reuses the existing `paid_from` enum (`drawer` / `outside`), like purchases and supplier payments, instead of a new check constraint. `returns.total` (the refund) is stored like `sales.total`; `returns.note` keeps the mockup's optional "ملاحظة".
3. The refund source is asked only when the refund is bigger than the drawer's expected cash; otherwise it is "من الدرج" (as the mockup says). When the expected cash is unknown (no close ever, first float not typed yet) the question isn't asked.
4. Everyone who may record a return sees the drawer's expected cash in that warning (it is cash, not cost).
5. Reasons: the mockup's list (الزبون رجّعها، فيها عيب، استبدال بحاجة تانية) + "سبب تاني" with typed text; the server accepts any non-empty reason up to 200 characters.
6. A sale with one product starts at 1 piece (as in the mockup); with several products every line starts at 0.
7. The "بضاعة تالفة" loss is not stored separately: it is return lines with resellable = false × unit cost (owner sees it on the screen as "بضاعة تالفة (خسارة)", `damagedCost` in the API).
8. A return movement on the product page shows "مرتجع R-0001" without a link (no return page of its own yet; the history page will list returns).
9. Recent sales of a product: the last 10, newest first, including ones already fully returned (marked "رجعت كلها").
10. The return id is made once per opened form, so pressing save again after no answer saves once; another user sending the same id gets "حصلت مشكلة".
11. Until the history page exists, the only ways in are the sale's page ("مرتجع", users with "يسجّل مرتجع") and the "سجّل مرتجع" button on the history placeholder (as on mockups/history.html). The return screen lights "سجل العمليات" and its back arrow goes there (mockup: data-nav / data-back = history).
12. A sale still on the device: the sale page shows no "مرتجع" button; opening the return screen for it says to send it first.

## Notes from block 05 part A (returns)
- The owner's dev database got migration 0007 only (empty tables); no return was saved there (the live check blocked every write to `/api/returns`).
- Monthly report (block 06): returns = Σ `returns.total` by the return's month; damaged loss = Σ return_lines (resellable = false) qty × unit_cost; resellable pieces' cost is reversed through the `return` movement (unit_cost = the sale line's).
- Not done here: returns in the owner home's "last operations" and the history list (part of the history page), alerts for damaged returns (alerts block).

## Stock count, log and alerts: decisions I made — please confirm
Stock count
1. The count's number (C-0001) is given when it starts; a cancelled count keeps its number, so the next one skips it (like other numbers).
2. No "start" button: the first number typed starts the open count (its "بدأه" is that person).
3. Picking or changing only the reason keeps the counted number and its system number (decision 13); typing a new number takes the system number at that moment (latest entry wins, decision 18). Typing the same number again changes nothing.
4. The reason is checked when the owner confirms (not while counting). Reasons: the mockup's list (قطعة مفقودة، تالفة، غلطة في التسجيل) + "سبب تاني" with typed text; no reason is preselected ("اختار السبب").
5. The confirm carries the version the owner reviewed: if someone counted something in between, it is refused with "راجع الجرد تاني".
6. A late offline sale (decision 14) is warned on the product's card and the review page and raised as an alert, but not corrected by itself; counting the product again fixes it (the new number takes the system number with the sale in it). Alerts cover open and confirmed counts.
7. A counted product can't be taken out of the count: type the system number (no difference = no change) or cancel the count.
8. A positive difference (more found) is also written at the average cost then; the average cost never changes.
9. The count page lists every product (search and scan filter it); "اتعدّ N من M" counts against all products.
10. After confirming, the page stays on the saved count (read-only, "تمام! المخزون اتعدّل" + a link to the alerts) instead of jumping to the alerts page as in the mockup.
11. An employee with "يجرد" also sees the review page (read-only, "صاحب المحل بس هو اللي يأكد الجرد") and saved counts, without costs.

Operations log
12. Employees see only their own operations (as the mockup note and the menu name "عملياتي" say). A count belongs to whoever confirmed it (the owner), so employees don't see counts there. The purchase total stays visible to the employee who bought (as on their done page); a count's value at cost is hidden without "يشوف أسعار الشراء".
13. No "رصيد افتتاحي" chip (the opening-stock screen was removed; past-dated purchases are purchases, sorted at the end of their day). The period defaults to "كل الشهور" (the list is paged, 30 per page) instead of this month. Picking a supplier shows only purchases.
14. Search: an operation number (S-/P-/R-/C-0001, or the number alone) or a product's name / second name / barcode, with the products list's search rules.
15. A return has no page of its own: its R-number is plain text and its sale number is shown; on the owner home a return opens its sale. Counts open `/stock-count/<id>`.

Alerts
16. `alert_reviews` is keyed by alert kind + source id (BUILD_PLAN had source type + id), because one sale line can be both below the price and past stock: two alerts, each seen on its own.
17. "Never bought" = a sale line with cost 0 (block 04 decision 14), so a product bought at cost 0 (free sample) shows too. "Late after close" is one alert per sale.
18. "شفت الكل" marks the alerts the page shows (50 per page), never ones not yet seen on screen. There is no "un-see". The archive is ordered by when they were seen.
19. Chips: the mockup's three always show (تحت الحد renamed "تحت السعر", since there is no minimum price), the other kinds when they have alerts.
20. A close difference has no "افتح العملية" link (a saved close has no page).
21. Owner home "محتاج انتباهك": "اليوم لسه ماتقفلش" only when today moved cash; the newest three unseen alerts; up to three products at 3 pieces or fewer (a never-bought product at 0 shows as "خلص").
22. `BUILD_PLAN.md` §2 not updated yet (not mine to change in this block): `count_status` gained `cancelled`; `stock_counts` has `version`, `confirmed_by`, `cancelled_by/at`; `stock_count_lines` has `entered_by/at`; `alert_reviews` uses `kind`.

## Notes from block 05 part B
- The owner's dev database got migration 0008 only (empty tables); no count, alert mark or other write was saved there (the live check answered every non-GET request except the login in the browser).
- Monthly report (block 06): count loss = Σ `adjustment` movements whose source is a stock count line, qty_delta × unit_cost (negative = loss); C-0001 → −12000.
- Live check (2026-12-26, headless Chrome, Vite 5173, owner): count, review, saved count, history, alerts and home at 1280 and 390 wide, real dev answers and filled states faked in the browser; a typed count number (Enter) sent the PUT (blocked) and showed the error on its card while the chip stayed "متصل"; "شفت الكل" sent the visible alerts; no page errors. Not tried: saving by leaving the field (blur doesn't fire in headless Chrome), a real phone camera scan on the count page, two people counting at once in two browsers.

## Block 04b: decisions I made — please confirm
1. `soldBy` (owner only) accepts any existing user, active or not; the sale's stock movements are also recorded under the seller. The app only uses it for a deactivated employee's unsent sales and for a refused sale the owner sends again.
2. Server answers to a queued sale: 200/201 sent; no answer, 502/503/504, 10 s timeout or 401 (session ended → login page) stop the run and keep the queue; 400/403/404/409 and other 4xx → refused (red, server's message), the next ones go on; 429, 500 and other 5xx → tried again on the next run.
3. Offline stock subtracts refused sales too (the goods left the shop).
4. Who sees which unsent sales: each user their own; the owner every sale on the device (other users' with their name). The chip and banner count what that user sees; the 24-hour warning counts every sale on the device.
5. The owner sees an active employee's unsent sales on home but can't send them (decision 23: sent when that employee logs in). Delete is only offered for refused sales, owner only, after a confirm.
6. Employee "بيعاتي النهارده" offline shows only this device's unsent sales of today, with "دي اللي على الجهاز بس. الباقي محتاج نت.".
7. Daily close counts every unsent sale on the device (any user: their cash is in the drawer). If some were sent just before closing, the numbers are reloaded and the user is asked to check them and close again.
8. Selling online: a sale that gets no answer (no net, 502–504, 10 seconds) is kept on the device (if the server did save it, the resend gets "saved before"); a 500 or a refusal shows the error as before and keeps the cart.
9. Screens that work offline: home, sell, sale page, products, product page, scan, more. The others show "الصفحة دي محتاجة نت…" (forms on them stay saved). Offline the stickers button is hidden; "منتج جديد" stays on the products list and opens that message.
10. A session snapshot counts for offline only if the device clock is not more than 5 minutes behind the last online check (setting the clock back can't stretch the 12 hours).
11. "حدّث" switches to the new version and reloads (and reloads anyway after 3 s if nothing happened). If another tab updates, this tab doesn't reload by itself; its banner stays.
12. The lock is checked every minute and only while offline; "جرّب تاني" on it checks the net.
13. Logout moved from `api.ts` to `sync.ts` (it needs the sync); online, it waits until this user's unsent sales were tried (up to 10 s each).
14. One device copy of the products and one session snapshot per device (not per user): the copy has no costs, so every user may see it.
15. Fonts: Marhey and Readex Pro as variable font files, Arabic + Latin subsets only (rare accented Latin letters fall back to the system font). Icon: "ملاذ" in Marhey on the tomato colour with a sun-coloured line; the 512 px file is also the maskable icon.
16. `API_PORT` (shell variable) points the Vite dev / preview proxy at another API port; default 3100.

## Block 04a: decisions I made — please confirm
1. **Ids from the device**: the sale id and each line id are made on the device (`newId()`, which works over plain http on phones; `crypto.randomUUID` needs https). Same sale id from the same user → the saved sale (200); from another user → refused (409). A line id already used by another sale → the whole sale is refused (409).
2. **Minimum price for the flag**: the server flags "below the minimum" against the minimum the device sent (decision 13). In 04a the device always sends the product's current minimum, but an edited app could send 0 and hide the flag. Want the server to also compare with the product's minimum at the sale time (from `price_history`) in 04b?
3. **Sale time**: a missing or unreadable time is refused (400), not replaced by the server's time; any past time is accepted, with no lower limit (decision 8). More than 10 minutes ahead → the server's time (decision 9).
4. **Limits**: up to 200 lines per sale, 100,000 pieces per line, total and cash received within 21,474,836.47 ج.م. (integer column). "Cash ≥ total" is checked by the server only (no database constraint).
5. **Who sees a sale**: employees open only their own sales, the owner all. On the product page, S-numbers link to the sale for the owner only (like purchases). The flags ("أقل من الحد", "أكتر من المخزون") are shown to employees too (they are not costs). The done page adds "تكلفة البضاعة دي" for cost viewers (not in the mockup).
6. **Sell screen**: no "منتج جديد" (not in the mockup); a product that isn't found says "مش لاقيينه. قول لصاحب المحل يضيفه." (also for the owner). The cash field follows the total until it is typed or a quick amount is picked; quick amounts = the total, then rounded up to 100, 500 and 1,000 ج.م. (as the mockup). "امسح وابدأ من الأول" asks first. The cart (lines with typed qty / price, cash, sale id) is kept as `malaz-draft:sale:<userId>`; stock and prices shown are always fresh.
7. **Product page "بيع"**: an outline button under "اشتري منه" (primary when the user can't purchase), with the mockup's warning when the stock is 0 or less. The scan screen got no "بيع" button (its mockup has none).
8. **Owner home**: cards = today's sales, expected in the drawer, pieces, value at cost (profit waits for block 06; "محتاج انتباهك" waits for block 05's alerts). Before the very first close the drawer card shows "sales − drawer purchases + الفكة"; once today is closed it shows "اليوم اتقفل" with the hand-over and float. Last operations mix purchases and sales by when they were entered (sales: when the server got them), show the sale time, and mark a flagged sale "تنبيه". Today = the Cairo day of the sale time.
9. **Employee home**: "بيعاتي النهارده" + "إجمالي بيعاتي" for employees who may sell; the mockup's "آخر عملياتي" list waits for block 05's history.
10. **Close screen**: closes the default day only (decision 17), no day picker (the API takes any day that isn't in the future or before the latest close). Sales of a skipped day are in no close (decision 16). "عدّيت كام" starts empty (the mockup shows it filled) so the drawer is really counted; the banknote count fills it. Float left starts at the opening float. A confirm dialog comes before closing (it can't be edited). The counting isn't kept on the device.
11. **Close rules**: the server recomputes everything when saving; if a sale arrived after the screen loaded and the count no longer matches, it asks for a reason and shows the new numbers. A reason (up to 300 characters) is required when counted ≠ expected and kept when given anyway (e.g. explaining an earlier close, decision 19). After the first close, an opening float sent by the screen is ignored (the previous close's float left counts). Float left ≤ counted (database check); hand over = counted − float left. Two closes are saved one at a time (a database lock). Same day again → 409 with the saved close; an earlier day than the latest close → 409; a future day → 400.
12. **After a close**: a drawer purchase cancelled later, like a sale arriving later (decision 10), doesn't change the saved close.
13. One line of `tests/purchasing.test.ts` changed: the owner home's operations are now purchases *or* sales, so the check reads `purchasedOn` only from purchases.

## Block 03: decisions I made — please confirm
1. **Cancel**: reversal movements use type `purchase` with negative qty (source = the line). Refused if any product of the purchase has a later movement, or its cache isn't what the purchase left. The cost history gets a `manual` row back to the old cost ("إلغاء شراء P-0001"); when there was no old cost (first ever purchase), no row is added and the history shows the purchase row with "اتلغى". Cancelled purchases are left out of supplier counts / month total / cost comparisons; they still show (marked) in lists. Past-dated purchases cancel the same way.
2. **Duplicate submission**: the screen's id is the purchase id, kept in the device draft. Same id again from the same user → the saved purchase is returned (200); from another user → refused. On an error the draft keeps its id, so a retry (also after Back or reload) can't save twice.
3. **Employees with "شراء"** open only their own purchases (owner: all). Without "يشوف أسعار الشراء" the done page shows pieces and the total only (no unit cost, no line totals). The cost ≥ min/selling warning is shown to cost viewers; the "غيّر سعر البيع" link to the owner only.
4. **New supplier from the purchase screen**: employees give a name only (the owner also an area); phone / notes / edit / deactivate are on the owner's page. Supplier limits: name 120, area 60, phone 30 (any text), notes 300 characters.
5. **Stock counts**: "N قطعة في المحل" and the owner home pieces / value count negative stock as 0. Stock value = Σ pieces × average cost. Filter chips follow decision 11 (متوفر > 3); the mockup's chip counts treat متوفر as "has stock", so the numbers differ from the mockup.
6. Same product picked again on the purchase screen: +1 on its line (decision 9). The server refuses a request with the same product on two lines. "اشتري منه" from a product page adds the product once; if it is already in the kept purchase, it is not +1.
7. Limits: up to 200 lines per purchase, 100,000 pieces per line, total within 21,474,836.47 ج.م. (integer column).
8. Price history page: cost line added to the chart (it was a selling-price chart); "المكسب في القطعة" and "لو اتباعت بأقل سعر" added (owner only, from average cost) since they need no sales.
9. Owner home: last 6 purchases (latest entered first, showing each one's date). Low-stock alerts ("محتاج انتباهك") wait for block 05's alerts.
10. **Past-dated purchases follow entry order in everything**, not only the average: they also become the product's last cost and last supplier (a "مش فاكر" one leaves the last supplier empty), exactly like a purchase entered today.
11. **Past date + "من الدرج"**: the server doesn't refuse; it saves "من برا الدرج" whatever was sent (the screen hides the choice and says so). "Past" = before today in Cairo on the server's clock; the screen sends no date for today, so the server's day counts. Any earlier valid date is allowed (no lower limit). Day only, no time. Dates of another year show the year ("30 نوفمبر 2025").
12. **Which date is shown**: a purchase shows its purchase date everywhere (done page — marked "(تاريخ قديم)" when entered later —, product's "آخر العمليات", supplier page and list "آخر شراء", owner home, cost rows in the price history table, "اشتريناه منين؟" / "قارن المورّدين"). Lists stay in entry order, except the supplier's own purchase list (by purchase date, newest first). The price chart's time axis stays the entry time.
13. **What is kept on the device**: the purchase screen (date, supplier incl. "مش فاكر", payment, lines as product id + typed qty/cost — the product's stock and prices are always fresh — its id, and whether the new-product box is open), the purchase screen's new-product box (own key), the new-product page, and the price-change form (one per product). Not kept: the product edit form and the new-supplier box (one field). A searched name / unknown barcode handed to "منتج جديد" (or a barcode from the scan screen) starts a fresh product form and replaces an older product draft. The new-product forms' "إلغاء" became "امسح" (asks first when something was typed). Drafts are cleared on logout only, not when the session ends by itself (so nothing is lost on a forced re-login).
14. **"منتج جديد" beside search** only for users with "يضيف منتجات"; others get no button and "مش لاقيينه. قول لصاحب المحل يضيفه." (also for an unknown scanned barcode). The aside's old "منتج مش متسجل؟ ضيفه" button was removed (the new one replaces it). A typed text of 6+ digits goes in as the barcode, anything else as the name.
15. **Old opening-stock rows** (owner's dev database): shown as "رصيد افتتاحي" (product movements, price history, supplier comparison and supplier page products). They no longer appear in the owner home's last operations, and the suppliers list lost its "من الدفتر" note. The owner's line "تاريخ الأسعار" link on the purchase screen now also shows on a product's first cost.
16. The date rules are checked by the server only (no database constraint).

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

## Notes from block 04b
- **Go live**: serve `sw.js`, `index.html` and `manifest.webmanifest` without long caching (`Cache-Control: no-cache`); the hashed files in `assets/` can be cached for long. Phones only run the service worker on real HTTPS (localhost is the only exception), so offline and "add to home screen" need the go-live domain + certificate; iPhones should use the home-screen icon (decision 6). Not checked yet: that the production Hono `serveStatic` sends `sw.js` / `.webmanifest` with the right content types.
- Offline can't be tried on `npm run dev` (no service worker in dev). To try it: an API on another port against the test database, `vite build`, `API_PORT=<port> npx vite preview --port 4174`.
- The service worker precaches about 1.5 MB (the scanner's wasm is ~960 KB), so the first visit downloads it once.
- `npm install` of `vite-plugin-pwa` (pulls `workbox-build`) reports `npm audit` warnings in dev dependencies; not addressed (build-time only).
- Live check (2026-12-26, API on 3200 → `malaz_test`, preview on 4174, headless Chrome): owner online → device copy without cost fields, no request outside the app, fonts loaded from our files; offline (network off + API stopped) → app opened from the snapshot, chip "أوفلاين", sold iO9 1 × 1,150 → kept on the device, reload offline → chip "أوفلاين · 1 مستنية", sale page "الرقم هيظهر لما تتبعت"; `/purchase` offline → "محتاجة نت"; scan offline found iO9 from the copy, unknown code → "مش على الجهاز ده…"; products offline "آخر تحديث …", iO9 4 قطع (5 − 1 unsent). Back online → sent at once as S-0001 (flagged below 1,200), stock 4 on the server and the copy. Offline logout → "الدخول محتاج نت", next online start called `POST /api/logout` before `GET /api/me`, the old cookie got 401. أحمد sold offline and logged out (confirm "عندك بيعة واحدة لسه متبعتتش…"), the owner deactivated him and logged in on the device → sent as S-0002 under أحمد محمد. Snapshot aged to 13 h offline → lock screen within a minute. A new `sw.js` → "فيه نسخة جديدة" banner, no reload by itself, "حدّث" reloaded. Not tried: real phones (iPhone home-screen app, Android), a real slow network (only the 10 s timeout logic), two tabs at once, storage full.

## Notes from block 04a (for 04b and later)
- **API is ready for the offline queue**: `POST /api/sales {id, createdAt, cashReceived, lines:[{id, productId, qty, unitPrice, minPrice}]}` (`src/server/sales.ts`); the device makes every id and the sale time; the answer carries `products:[{id, onHand}]` to refresh the device copy. `sales.created_at` = sale time, `received_at` = when the server got it.
- The sell cart is a normal draft (`malaz-draft:sale:<userId>`), cleared on logout. 04b's queue of unsent sales must live elsewhere so logout doesn't clear it (decision 12).
- **Daily close numbers** come from one function, `drawerNumbers()` in `src/server/daily-close.ts` (close, preview, owner home). Block 05 fills `cashRefunds` there (now always 0). `onCairoDay()` there turns a Cairo day into a time range (uses the indexes).
- **Flags for block 05 alerts**: `sale_lines.below_list_price` (every sale below the price, owner 2026-12-24), `stock_went_negative`, `unit_cost = 0` (never bought, decision 14), `daily_closes` with counted ≠ expected, and sales whose Cairo day was already closed when they arrived (`received_at` after the close's `closed_at`, decision 10).
- `costTotal` added to `COST_FIELDS` (sale line `unitCost` was already there).
- Live check: the owner's dev database got migration 0005 only; no sale or close was saved there. The full sell → done → close flow was clicked through on a throwaway server using the test database.

## Notes from block 03
- **Ledger**: `stock_movements.source_id` = the purchase line (purchase and its cancel). Block 04 sales point at the sale line. Old rows from the removed opening-stock screen point at a `price_history` row (`source = 'opening'`); the enum values `opening` stay so those rows remain valid history. A product's cost "events" (purchases that weren't cancelled + the latest old opening row) feed "اشتريناه منين؟", supplier comparison and the supplier page (`src/server/ledger.ts`).
- **Purchase date** (migration 0004): `purchases.purchased_on` (Cairo day; 0004 back-filled existing rows from `created_at`, hand-edited after drizzle-kit, which generated a plain `NOT NULL` column). Reports count a purchase in the month of `purchased_on`; the average cost, last cost and cost history follow `created_at` (entry order). `cairoToday()` / `isDayText()` in `src/shared/purchasing.ts`.
- **Weighted average** lives in `src/shared/stock.ts` (`weightedAverage`, `Math.round` to whole piasters; negative stock counts as 0). Low stock: `LOW_STOCK_MAX = 3`, `stockLevel()`.
- **Purchase lines keep the product's cache from before** (`on_hand_before`, `avg_cost_before`, `last_cost_before`, `last_supplier_id_before`, `cost_changed`) so a cancel is exact. Products are locked (`for update`) while a purchase or cancel is saved.
- **Cost fields** added to `COST_FIELDS`: `lastSupplierName`, `unitCost`, `lastCostBefore`, `lastSupplierNameBefore`, `costChanged`, `avgCostAfter`, `supplierPrices`. Movements on the product page carry quantities only.
- **Drafts**: `useDraft(key, blank, fresh?)` in `src/client/draft.ts`, keys `malaz-draft:<form>:<userId>` (`purchase`, `purchase-new-product`, `product-new`, `price:<productId>`); nothing is stored while the form is blank; `logout(userId)` clears that user's keys. Block 04's sale screen can reuse it.
- **Block 04**: purchases paid "من الدرج" (`paid_from = drawer`, not cancelled) go into the daily close's cash out — use `purchased_on` for the day (past-dated ones are always `outside`). Sales must write `stock_movements` (type sale, source = sale line) — a sale on a product also closes its purchase's cancel.
- **Block 05**: until stock counts exist, every `adjustment` movement is shown as "تصحيح الرصيد الافتتاحي" (old opening corrections); stock-count adjustments need their own source so they show as "تعديل جرد". Links to `history.html` ("سجل المنتج كله", supplier "كل العمليات") left out until then.
- Tests use dates relative to the run day: "30 Nov" = last day of last month, "3 Dec" = today (`tests/purchasing.test.ts`).
- The purchase screen's camera button reuses the scan screen's camera; scanning or typing an unknown barcode opens the inline new product (with "يضيف منتجات").
- `crypto.randomUUID` needs https, so the app makes the purchase id with `crypto.getRandomValues` (works over plain http on the phone too).
- The owner's dev database got migrations 0003 and 0004 only; no data was added. After 0004 it still has its 4 purchases (dated 23 Dec), 7 movements and 2 old opening cost rows, and its product / purchase / supplier / home data loads.
- `mockups/opening-stock.html` stays in the mockups folder (not touched) but no screen uses it any more.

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

## Owner adjustments (2026-12-23, after the 04a build) — replace earlier decisions where they differ
**A. Shop barcodes (replaces block 02's typed / several barcodes)**
1. Every product gets one barcode made by the app: EAN-13 in the in-store range (starts with `2`), the next free number, check digit included.
2. Only our codes: no typed or factory barcodes. The new-product forms have no barcode field; the product page has no add / remove barcode; an unknown scanned code offers "منتج جديد" (which gets a new shop code) but no "add to an existing product".
3. Products that exist already get a shop code once (migration); their old barcodes are removed.
4. "اطبع الباركود": print stickers from the browser (any printer), with the number of copies.
5. A shop code is never changed or removed (old stickers keep working).

**B. Paying suppliers later (آجل) — moved from "not in v1" into v1**
6. Purchase: "دفعنا كام" (defaults to the total); the rest is owed to the supplier.
7. Supplier page: "دفعنا له" — amount, date, from the drawer or from outside; from the drawer counts in that day's close.
8. Payments count against the supplier's total balance (not a single purchase); the supplier page shows purchases, payments and "لسه علينا له كام".
9. Optional due date for the rest; suppliers with an overdue amount stand out on the suppliers list.
10. Owner only records a partial payment or a later payment; employees who buy save fully paid purchases only.
11. A past-dated purchase with "مش فاكر" (no supplier) must be fully paid.
12. Cancelling a partly paid purchase: the amount owed goes back down; payments already made stay as a credit with that supplier.
13. Daily close: a drawer purchase counts what was paid at the time; later payments from the drawer count on their day.

**C. New cost → new selling price**
14. In the purchase, when an existing product's cost differs from its last cost, its selling price is shown on that line and can be changed there (owner); saved as a `price_history` row with the reason "التكلفة اتغيرت في الشراء P-…".

**D. No minimum price**
15. The minimum price is removed everywhere. The set selling price is the reference: selling below it → warn + flag (never blocked). Employees see the selling price.
16. `CLAUDE.md` and `BUILD_PLAN.md` are updated to match.

**E.**
17. A day nobody closed: the close screen offers the oldest day after the latest close that moved cash (a sale, drawer money paid when buying, a supplier payment from the drawer); skipping it is still allowed. After closing an earlier day, "اقفل اليوم اللي بعده" moves on; an older day is marked "(اليوم ده ماتقفلش)".
18. Unknown barcode while selling: the owner and users with "يضيف منتجات" can add the product from the sell screen; it goes into the cart (saved with past-stock flag and cost 0).

## Owner adjustments: decisions I made — please confirm
Barcodes
1. One shop code per product, kept in `product_barcodes` (now one row per product); the number comes from a Postgres sequence, so a number can be skipped (e.g. a failed save) but never reused. Existing products got codes in the order they were created (`2000000000015`, `…022`, …); the old factory codes were removed, so scanning a factory code now says "مش متسجل".
2. Sticker: 50 × 30 mm label with the name, bars and digits; labels flow across an A4 / any page (no label-sheet layout yet). Copies 0 = skip that product; at most 500 per product. From the products list it prints the products shown (after a search), copies = stock (at least 1).
3. A code typed by hand (e.g. 12 digits without the check digit) is only found when it matches a shop code exactly.

Supplier credit
4. Paying a supplier more than we owe is allowed (with a warning); it becomes a credit ("لينا عنده").
5. A payment dated in the past is always "من برا الدرج" (like past-dated purchases); payments can't be dated in the future.
6. Payments are allowed to a deactivated supplier (to settle an old balance).
7. The due day must be on or after the purchase day, and only when something is left to pay.
8. "فات ميعاده" on a supplier: the balance is above 0 and some not-cancelled purchase still has a rest whose due day has passed (payments are not matched to purchases).
9. A cancelled purchase's paid money always stays as a credit, even when it was paid in full (before, a cancelled purchase simply disappeared). The cancel confirmation says so and suggests, when re-entering the purchase correctly, to put in "دفعنا كام" only what was paid beyond the credit (or 0).
10. In the daily close, a cancelled drawer purchase now still counts as cash out (the money left the drawer). This changed block 04a's test: the cancelled 550 drawer purchase now counts, so cash out is 790 (was 240) and the close numbers changed with it.
11. Paid / due / balance / payments are cost data: employees never get them (they can still buy, always fully paid).

Selling price
12. The new selling price field shows on a purchase line when the cost differs from the last cost (a first cost counts as different); the server accepts it from the owner whenever it differs from the current price.
13. A cancel puts back the old selling price only if nobody changed the price since that purchase (else it leaves the newer price alone).
14. Old sales (before 0006) got `list_price` from the price history at their time, and are flagged if they were sold below it (so the 1 dev sale at 1,200 is not flagged; S-0001 in the story, 1,100 < 1,200, is now flagged).
15. Price 0 (a gift) is still allowed and flagged.

Sell screen
16. A new product made from the sell screen keeps its own draft (separate from the purchase screen's), and the scanned unknown code is never used as its name or barcode.

## Block 04 decisions (owner, 2026-12-23) — all as recommended (in brackets)
1. Opening float on the very first close. [The first close asks for it; after that it is the previous close's "float left".]
2. A wrong sale before returns exist (block 05). [No cancel in 04; returns come in block 05.]
3. Discount on the whole cart. [No, price per line only, as in the mockup.]
4. Same product twice in one cart at two prices. [No; picking it again adds 1 to its line.]
5. Price 0 (a gift). [Allowed, flagged as below the minimum.]
6. Cash received less than the total. [Refused ("المبلغ ناقص"); lower the price instead.]
7. Employees see the minimum price and the warning while selling. [Yes, as in the mockup.]
8. Which day a sale belongs to. [The Cairo day of the device's sale time, even if sent the next day.]
9. Device clock in the future. [More than 10 minutes ahead → the server's time is used.]
10. Offline sale arriving after its day was closed. [Saved, keeps its day, the close isn't changed; the owner is alerted in block 05.]
11. How long unsent sales may wait. [No limit; a warning after 24 hours.]
12. Logout with unsent sales. [Warn; they stay on the device and are sent at that user's next login.]
13. Minimum price checked at sale time, and stock-before kept for alerts. [Yes: add `sale_lines.min_price` and `on_hand_before`.]
14. Selling a product that was never bought (average cost 0). [Cost snapshot 0, flagged for the owner.]
15. Who may close the day. [Owner + employees with "يقفل اليوم"; they see the expected amount (cash, not cost).]
16. A day with no close. [Allowed; the next close's float comes from the latest close.]
17. Shop open past midnight. [Before 6 am, the close defaults to yesterday if it isn't closed.]
18. Home cards now. [Owner: today's sales, expected in the drawer, sales in last operations; profit waits for block 06. Employee: my sales today.]
19. Fixing a saved close. [Never edited; explain it in the next close's reason.]
20. Two people closing at the same moment. [The first is saved; the second sees it.]
21. Closing an earlier day after a later one. [Refused.]
22. Typing a password offline after a logout. [No; offline only continues a session checked online within 12 hours.]
23. One device, two users, offline. [Each user's sales stay theirs; sent when that user is logged in.]
24. Employee deactivated with unsent sales on a device. [Sent under the employee's name when the owner logs in on that device.]
25. Hosting and backups. [At go-live, not in block 04.]
26. Split block 04 into 04a (online sales + daily close) and 04b (offline + sync). [Yes.]

## Block 04b decisions (owner, 2026-12-26) — all as recommended
Branch `feature/block-04b-offline` (from `feature/block-04-sales` after the owner pushed it). Plan by a read-only sub-agent; the already-decided offline rules are block 04 decisions 8–12 and 22–24.
1. Unsent sales are kept in localStorage, one key per sale (like the drafts). No Dexie; BUILD_PLAN §1 updated.
2. A queued sale the server refuses for good stays on the device in red with the server's message and "جرّب تاني"; the owner can send it under the seller's name (like decision 24); never deleted automatically, only by the owner after a confirm.
3. A device offline sells at an old price after the owner changed it: flagged like any sale below the price (the server compares with the price at the sale time); no special mark.
4. Daily close on a device with unsent sales: try to send them first; if some are left, warn with the count and total, and let the close go ahead.
5. No per-device view of unsent sales for the owner in v1; each device shows its own, plus the 24-hour warning.
6. iPhones use the home-screen icon, not a Safari tab (own storage, no 7-day clean-up).
7. The 12 offline hours run out while selling: a sale being confirmed finishes, then the app locks ("وصّل النت عشان تكمّل"); the cart and unsent sales stay.
I'll assume: the device copy never holds costs; no S-number until sent; a product made on another device can't be sold offline until the net is back; offline stock = device copy minus this device's unsent sales; fonts self-hosted as files; a simple logo icon; `navigator.storage.persist()` asked after the first queued sale; a device clock behind is accepted; two tabs are harmless (one sync runner, server saves once).
Found while planning: a logout made offline leaves the httpOnly session cookie working (`src/client/api.ts` `logout` ignores the failed call) — fixed in 04b with a "logout pending" flag sent at the next online start. Fonts load from Google (`src/client/index.html`) — self-hosted in 04b.

## Receipts (owner, 2026-12-26) — first part of block 05, all as recommended
Branch `feature/block-05-inventory`. No mockup; receipts move from "Ideas for later" into v1.
1. Printed from the browser on an 80 mm thermal roll; the same page prints at the top of an A4 sheet.
2. Content: shop name and logo, address and phone, sale number S-… with its barcode (Code 128, our own SVG), date and time, seller, lines (name, qty, price, line total), total, cash received, change, a footer line.
3. Footer: the shop's return rule. **Address, phone and footer text still to come from the owner** (placeholders in one file until then).
4. A button "اطبع الإيصال" on the sale-done page and on the sale's page later; never printed automatically.
5. A reprint is marked "نسخة".
6. An offline sale (no S-number yet) prints without number and barcode, marked "الرقم هيظهر لما تتبعت"; it can be printed again once sent.
7. Only the price the customer paid is shown (no list price, no discount line).

Built: `/sales/:id/receipt` (`src/client/pages/Receipt.tsx`, works offline for a sale still on the device), our own Code 128 B in `src/shared/barcode.ts` (test `tests/barcode.test.ts`), shop details in `src/shared/shop.ts` (address/phone empty, footer = placeholder until the owner confirms), "اطبع الإيصال" on the sale page. Live check: the printed S-0002/S-0001 barcodes scan back (Chrome's own reader and our zxing scanner); 80 mm and A4 PDFs one page; stickers still 3 per row on A4.

Receipts: decisions I made — please confirm
1. No `@page size`: the printer's paper is used (the roll's driver gives 80 mm; on A4 it prints at the top, centred). Only the margin (3 mm) is set, and only while the receipt page is open, so stickers keep theirs.
2. Opened from the "just sold" page → original; from the sale's page later → "نسخة", even if it was never printed before. Going back from an original returns to the "just sold" page.
3. A sale the server refused has no print button; its receipt page says it can't be printed.
4. The receipt shows the number of pieces ("6 قطع") above the total; barcode modules are 0.5 mm (S-0001 ≈ 60 mm wide, 12 mm tall).
5. Logo printed as an outlined "ملاذ" bubble (no filled backgrounds on thermal paper).
6. Closing line: "شكراً لزيارتك، نوّرتنا! مستنيينك تاني". Cash label: "استلمنا كاش", change: "الباقي".
7. Who may open a receipt: same as the sale's page (permission to sell).
8. The offline banner is now hidden when printing (any page).

## Block 05 decisions (asked 2026-12-26; owner said "resume with other pages" without changes, so built as recommended in brackets — owner confirms at review)
Returns: 1 find the sale [scan the receipt; without one, search the product and pick from its recent sales; S-number works] · 2 part of a sale [yes, pieces per product] · 3 resellable piece into avg cost [yes, same formula] · 4 refund amount [exactly what was paid] · 5 damaged [refund, no stock, cost as a separate "بضاعة تالفة" loss] · 6 refund bigger than the drawer [ask "الفلوس طلعت منين؟" drawer/outside, warn] · 7 today already closed [outside only] · 8 other day than the sale [counts on the return's day] · 9 time limit [none, warning after 14 days — may follow the receipt footer rule] · 10 exchange [return + new sale] · 11 employee returns another's sale [yes, no costs] · 12 sale still on a device [send it first].
Stock count: 13 selling during a count [difference fixed when counted] · 14 late offline sale after a count [warn on review + alert] · 15 who confirms [owner only] · 16 full or partial [any products; others unchanged] · 17 counter sees system number [yes] · 18 two counters [one shared draft on the server, last entry wins].
Log and alerts: 19 log lists [sales, purchases (cancelled marked), returns, confirmed counts] · 20 alert kinds [below price, negative stock, never bought, late after close, close difference, count difference, damaged return; owner only] · 21 seen [per alert + "شفت الكل", archive tab].
Assumed: one condition per product per return; reason required for count differences; negative stock fixed by the count; owner may cancel an open count (kept); a returned flagged sale keeps its alert.

## New product inside a purchase (owner, 2026-12-26)
- The "منتج جديد" form on the purchase screen asks name, quantity, purchase cost per piece and selling price together; the purchase line arrives complete and does not ask for the selling price again (the line is marked `created`). The cost is not saved with the product: it goes on the purchase line and counts only when the purchase is confirmed. On the sell screen the form is unchanged (name + selling price).

## Passwords (owner, 2026-12-26)
- The owner changes their own password in the app: "حسابي" card at the top of الموظفين → current password + new one twice. This device stays logged in; the owner's other sessions end. Wrong current passwords count like wrong logins (5 → 5-minute pause). `POST /api/me/password`, owner only.
- Employees can't change their own password; the owner sets it (الموظفين → غيّر الباسورد), as before.
- A forgotten owner password: reset on the server with `npm run user:reset-password -- owner`; no in-app recovery and no recovery code (owner chose this, 2026-12-26). Steps in README "If the owner forgets their password"; at go-live, add the exact server command there.

## Menu groups (owner asked 2026-12-26: "cluster the menu"; groups chosen by Claude — confirm)
- Home on top, then **البيع والدرج** (بيع، قفل اليوم) · **البضاعة** (المنتجات، شراء، المورّدين، الجرد) · **المتابعة** (التنبيهات، سجل العمليات، التقارير، تصدير التقرير on the phone) · **الإدارة** (الموظفين). Same groups on the PC side menu and the phone's "المزيد" page (`GROUPS` in `src/client/nav.ts`); empty groups are hidden, so an employee sees only theirs. The bottom bar is unchanged.

## Parked sales (owner, 2026-12-26)
- A customer still deciding: the seller parks the cart, serves the next customer, then picks it up again ("كمّل").
- Label: automatic ("من 10 دقايق · 3 قطع · 1,380 ج.م.") plus an optional short name typed when parking.
- Nothing is held: a parked sale is only a note on this device for this user; stock changes only when the sale is saved (the usual past-stock warning when it is finished).
- Logout: with parked sales, ask first ("عندك بيعتين مركونين، هيتمسحوا لو خرجت. تخرج؟"); on yes they are deleted with the other drafts.
- Parked sales from before today (Cairo day) are deleted the next time the sell page opens.

## Parked sales: decisions I made — please confirm
1. Where: "بيعات مركونة" at the top of the sell page (above the search), newest first; "ركّن البيعة" under the cart, opening a small form (name up to 40 letters, "ركّن" / "إلغاء"). No name → "زبون من غير اسم".
2. A resumed cart keeps its name: it shows beside "في السلة", fills the name field if parked again, and goes with it when it is parked automatically. Its "من … دقايق" restarts from the new park.
3. The logout question counts today's parked sales only (older ones would be deleted anyway); it comes before the existing "unsent sales" question.
4. Parking closes the "منتج جديد" form (what was typed there stays as its own draft).
5. Device storage full while parking or resuming: nothing changes, the cart stays, and a message says so.
6. The label counts the typed prices and only products still on the device copy (deleted ones are dropped on resume, as the cart already does).
7. Old ones are also cleaned when coming back to the page (another tab / app), not only on opening it.
8. The same parked sale resumed in two tabs keeps one sale id, so the server saves it once.

## Order and stickers (owner, 2026-12-26)
- Blocks 05 (history, returns, stock count, alerts) and 06 (reports) come **before go-live**; BUILD_PLAN §3 updated.
- Stickers show the selling price at printing time under the barcode (built on `feature/block-04b-offline`).
- After a selling-price change, the app offers "اطبع ملصقات بالسعر الجديد" with one sticker per piece in stock: on the price form after saving, and on a purchase that set a new selling price (owner: agreed).

## Flags (owner, 2026-12-24)
- Every sale below the selling price in force is flagged, however small the difference; a sale is never refused. The seller sees the warning while selling and on the done page (built); the owner sees the flagged sales in the alerts (block 05) and in the reports (block 06).

## Open questions (waiting for the owner)
1. Repo is public — fine for now (owner, 2026-12-20); revisit before go-live.
2. Domain name — needed at go-live.

## Ideas for later (not in v1)
- Card / wallet payments, customer & supplier credit (آجل), receipts (print/WhatsApp), warranty tracking, expenses / net profit, offline purchases/returns/stock counts.
