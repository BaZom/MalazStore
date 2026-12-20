# Progress

## Done
- 2026-12-20 — Design approved: 26 HTML mockup pages in `mockups/` (Direction 1 "Friendly neighbour"), incl. suppliers and price history.
- 2026-12-20 — Build rules in `CLAUDE.md`.
- 2026-12-20 — Local git repo initialised; first docs-only commit on `main` (not pushed yet).

## Next
- Setup step (block 0): repo, local Postgres (Docker), migrations, design tokens, seed = December story, CI.

## Decisions
- 2026-12-20 — Stack agreed (see `BUILD_PLAN.md` §1). Repo `BaZom/MalazStore`; review in GitHub Desktop + PRs.
- 2026-12-20 — Offline login lasts 12 hours (owner said "some hours, mostly online"); configurable.

## Open questions (waiting for the owner)
1. Repo visibility: it is readable without login (public?) — make it private?
2. Owner to run `gh auth login` with the personal account so branches can be pushed and PRs opened.

## Ideas for later (not in v1)
- Card / wallet payments, customer & supplier credit (آجل), receipts (print/WhatsApp), warranty tracking, expenses / net profit, offline purchases/returns/stock counts.
