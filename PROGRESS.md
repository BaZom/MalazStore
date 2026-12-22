# Progress

Decisions and the data model live in `BUILD_PLAN.md`. This file tracks status only.

## Done
- 2026-12-20 — Design approved: 26 HTML mockup pages in `mockups/` (Direction 1 "Friendly neighbour"), incl. suppliers and price history.
- 2026-12-20 — Stack agreed; build rules in `CLAUDE.md`.
- 2026-12-20 — Repo pushed to `github.com/BaZom/MalazStore` (`main`: plan, rules, mockups).
- 2026-12-20 — Cleanup: removed duplicate design PDF, tidied mockup CSS, plan updated (story/test data, daily close, flags, permissions).

- 2026-12-20 — Block 00 setup (branch `feature/block-00-setup`): project skeleton, Docker Postgres, first migration (users, suppliers, products, product_barcodes), design CSS + RTL shell (phone + PC), December base data seed, money + plural helpers, CI. 12 tests pass.
- 2026-12-22 — Block 01 foundation & access built (branch `feature/block-01-access`), **waiting for owner review**: login/logout with sessions (30 days, renewed on use), 5-wrong-tries pause, owner and employee homes (quick actions only), employees page (add, permissions, reset password, deactivate/reactivate), "more" page with logout, server-side permission checks, cost-hiding helper, owner password reset command. 23 tests pass.

## Next
- Block 00 reviewed and pushed by the owner (2026-12-22); PR to merge.
- **Block 01 — foundation & access** on `feature/block-01-access` (branched from `feature/block-00-setup`).
  Scope (mockups: login, home-owner, home-employee, employees, more): login/logout with sessions, owner vs employee home, owner creates employees and sets permissions, deactivate (keeps history), server-side permission checks. Done when: tests prove login, wrong password, deactivated user refused, employee cannot reach owner-only API or see costs.
  Work plan: a sub-agent builds it from a narrow brief; the main session reviews.
  Built; waiting for the owner's review and PR.
- Block 02 — product catalog, after block 01 is merged.

## Block 01 decisions (owner, 2026-12-22)
1. Stay logged in online: 30 days, renewed on each use, until logout. (Offline login: 12 hours, from BUILD_PLAN.)
2. Forgotten password: the owner resets an employee's password; the owner's own is reset by a server command.
3. Wrong passwords: a 5-minute pause after 5 wrong tries for that username.
4. Deactivated while logged in: logged out at their next action.
5. One owner account only in v1.
6. Home pages: quick actions only for now; sales, drawer and profit cards arrive with blocks 04–06 (no fake zeros).
7. Password rule: at least 8 characters, nothing else.

## Notes for later blocks
- Block 02: products can have several barcodes. Mockups show one barcode field: add "add another barcode" on the product page, and when a scanned barcode is unknown offer "new product" or "add to an existing product". Search rules in `BUILD_PLAN.md` §2 (second name, Arabic letter normalising, no outside lookup).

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
