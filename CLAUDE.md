# Malaz Store — rules for building

Family shop app (ملاذ ستور), Arabic-first web app for phone + PC browsers, one shop. Claude builds; the owner of this repo reviews every block.

## Sources of truth (read these, don't guess)
- `BUILD_PLAN.md` — stack, data model, build order, decisions.
- `mockups/` — the approved UI (start at `mockups/index.html`; styles in `mockups/assets/malaz.css`). Build screens to match them.
- `PROGRESS.md` — what is done, what is next, open questions. **Read it at the start of every session; update it at the end of every block.**

## 1. Keep context, avoid hallucinations
- Read a file before changing or describing it. Never describe code, APIs or behaviour you haven't checked.
- For libraries, check the installed version and its docs before using an API; don't rely on memory.
- If something is unknown, say so and check — or ask. Don't fill gaps with assumptions.
- Say what was verified (tests run, page opened) and what wasn't.

## 2. Sub-agents
- Use a sub-agent for wide searches, research, or independent parallel work, so the main session stays small.
- Give each one a narrow brief with the exact files it owns; it must not touch other files.
- Don't use one for a task of a few tool calls.

## 3. Simplest approach that fulfils the task
- Fewest moving parts: no extra libraries, layers or abstractions unless the task needs them.
- No features beyond the current block. Note ideas in `PROGRESS.md` instead.

## 4. Edge cases: ask first
- When a case isn't covered by `BUILD_PLAN.md` or the mockups (e.g. what happens on a conflict, a negative value, a missing field), **stop and ask** before deciding.
- Collect several questions into one message when possible.

## 5. Tests: focused, not exhaustive
- Test what costs money if wrong: stock movements, costs/average cost, sale totals, returns, report numbers, permissions.
- Each block's "done when" gate from the design = one or a few tests using the December example story.
- No tests for plain UI layout or trivial code. Keep the suite fast.

## Product rules (never break)
- Stock is never edited directly; every change is a new movement. Prices are never overwritten; changes add a `price_history` row.
- Sales are never blocked: a price below the selling price or selling past stock → warn + flag for the owner. There is no minimum price; the selling price set/edited is the reference.
- Employees never see costs or profit.
- Cash only (v1). Money stored as integer piasters.
- UI text in warm Egyptian Arabic with correct plurals (قطعة واحدة، قطعتين، 3 قطع، 11 قطعة).

## Workflow
- One block at a time, in `BUILD_PLAN.md` order. Each block ends with its tests passing and a review by the owner before the next starts.
- New features: a feature branch per block (`feature/block-01-access`, …) → pull request → the owner reviews (GitHub Desktop, then the PR) and merges.
- Small docs/housekeeping changes go straight to `main`, only when the owner says so for that change.
- Don't commit, push or deploy unless asked.
