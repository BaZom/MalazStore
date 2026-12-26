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

Log in as `owner`, `ahmed` or `mohamed` with `SEED_PASSWORD`. The owner sets employees' passwords on the employees page and changes their own there too ("حسابي", needs the current password). A forgotten owner password: see below.

| Command | What it does |
|---|---|
| `npm run dev:phone` | Same as `npm run dev`, but the app is served over **https** so phones can use the camera to scan (see below) |
| `npm test` | Tests (rebuilds the test database first) |
| `npm run typecheck` | TypeScript check |
| `npm run db:generate` | New migration after changing `src/server/db/schema.ts` |
| `npm run build` / `npm start` | Production build / serve it on `PORT` |
| `npm run user:reset-password -- <username>` | Set a new password on the server (for the owner's own forgotten password; asks for it twice, hidden). Logs that account out everywhere |

## If the owner forgets their password

There is no "forgot password" link in the app (owner decision, 2026-12-26): only someone with access to the server can reset it.

1. Open a terminal on the server, in the app's folder.
2. Run `npm run user:reset-password -- owner`. It asks for the new password twice without showing it (at least 8 characters).
3. Every device logged in as the owner is logged out. Give the owner the new password; they can change it again in the app (الموظفين → حسابي).

At go-live this section gets the exact command for the server (e.g. run inside the app's container).

## Scanning with a phone's camera (dev)

Phone browsers only open the camera on https. `npm run dev:phone` starts the same dev server over https with a self-signed certificate (made on the first run and kept in `node_modules/.vite`; nothing to commit).

1. Mac and phone on the same Wi-Fi. Run `npm run dev:phone` and note the `Network:` address it prints, e.g. `https://192.168.1.20:5173`.
2. Open that address on the phone. The browser warns that the connection isn't private (the certificate is self-made): iPhone Safari → "Show Details" → "visit this website"; Android Chrome → "Advanced" → "Proceed". Once per phone.
3. Log in, open "امسح باركود" and allow the camera.

Stop `npm run dev` first: both start the API on port 3100 and the app on 5173.

## Layout

```
src/client/   React app (screens, styles ported from the mockups)
src/server/   Hono API; db/ = schema, migrations runner, seed
src/shared/   Code used by both (money, Arabic plurals, permissions, product search rules)
drizzle/      SQL migrations (generated, committed)
tests/        Vitest
```
