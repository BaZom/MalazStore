# Progress

Decisions and the data model live in `BUILD_PLAN.md`. This file tracks status only.

## Done
- 2026-12-20 — Design approved: 26 HTML mockup pages in `mockups/` (Direction 1 "Friendly neighbour"), incl. suppliers and price history.
- 2026-12-20 — Stack agreed; build rules in `CLAUDE.md`.
- 2026-12-20 — Repo pushed to `github.com/BaZom/MalazStore` (`main`: plan, rules, mockups).
- 2026-12-20 — Cleanup: removed duplicate design PDF, tidied mockup CSS, plan updated (story/test data, daily close, flags, permissions).

- 2026-12-20 — Block 00 setup (branch `feature/block-00-setup`): project skeleton, Docker Postgres, first migration (users, suppliers, products, product_barcodes), design CSS + RTL shell (phone + PC), December base data seed, money + plural helpers, CI. 12 tests pass.

## Next
- Block 00 reviewed and pushed by the owner (2026-12-22); PR to merge.
- **Block 01 — foundation & access** on `feature/block-01-access` (branched from `feature/block-00-setup`).
  Scope (mockups: login, home-owner, home-employee, employees, more): login/logout with sessions, owner vs employee home, owner creates employees and sets permissions, deactivate (keeps history), server-side permission checks. Done when: tests prove login, wrong password, deactivated user refused, employee cannot reach owner-only API or see costs.
  Work plan: a sub-agent builds it from a narrow brief; the main session reviews.
  Waiting for owner answers to the block 01 questions below before building.

## Block 01 questions (waiting for the owner)
1. Stay logged in (online): how long on a device? Suggest 30 days, renewed on each use, until logout.
2. Forgotten password: owner resets an employee's password. Owner forgets their own → reset by a server command. OK?
3. Wrong passwords: suggest a 5-minute pause after 5 wrong tries for that username.
4. Deactivated while logged in: logged out at once (next action). OK?
5. One owner account only in v1?
6. Home pages show sales/drawer/profit, which arrive in blocks 04–06. Suggest: build the homes now with quick actions only; each card appears with its block (no fake zeros).
7. Password rule: suggest at least 8 characters, nothing else.

## Notes for later blocks
- Block 02: products can have several barcodes. Mockups show one barcode field: add "add another barcode" on the product page, and when a scanned barcode is unknown offer "new product" or "add to an existing product". Search rules in `BUILD_PLAN.md` §2 (second name, Arabic letter normalising, no outside lookup).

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
