# ملاذ ستور · Malaz Store

Stock and sales web app for a family shop. Arabic-first, works on phone and PC browsers, keeps selling when the internet drops.

- **Design:** open `mockups/index.html` (approved screens).
- **Plan, stack and data model:** `BUILD_PLAN.md`
- **Status:** `PROGRESS.md`
- **Rules for building:** `CLAUDE.md`

## Run it locally

Needs Node 26 (see `.nvmrc`) and Docker.

```sh
cp .env.example .env      # then set SEED_PASSWORD
npm install
npm run db:up             # Postgres in Docker (also creates the test database)
npm run db:migrate
npm run db:seed           # December example data: owner, ahmed, mohamed / SEED_PASSWORD
npm run dev               # app on http://localhost:5173, phones on the same Wi-Fi: http://<mac-ip>:5173
```

Log in as `owner`, `ahmed` or `mohamed` with `SEED_PASSWORD`. Employees' passwords are reset by the owner on the employees page; the owner's own password with `npm run user:reset-password -- owner` on the server.

| Command | What it does |
|---|---|
| `npm test` | Tests (rebuilds the test database first) |
| `npm run typecheck` | TypeScript check |
| `npm run db:generate` | New migration after changing `src/server/db/schema.ts` |
| `npm run build` / `npm start` | Production build / serve it on `PORT` |
| `npm run user:reset-password -- <username>` | Set a new password on the server (for the owner's own forgotten password; asks for it twice, hidden). Logs that account out everywhere |

## Layout

```
src/client/   React app (screens, styles ported from the mockups)
src/server/   Hono API; db/ = schema, migrations runner, seed
src/shared/   Code used by both (money, Arabic plurals)
drizzle/      SQL migrations (generated, committed)
tests/        Vitest
```
