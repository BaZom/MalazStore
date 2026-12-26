// Login, sessions and permission checks (BUILD_PLAN.md §2 "Auth": own sessions, argon2, httpOnly cookie).
import { createHash, randomBytes } from 'node:crypto';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { sessions, users } from './db/schema.ts';
import { env } from './env.ts';
import { can, passwordProblem, PERMISSIONS, type Me, type Permission, type Permissions } from '../shared/permissions.ts';
import { minutes } from '../shared/plural.ts';

export type AppEnv = { Variables: { user: Me } };
type UserRow = typeof users.$inferSelect;

export const SESSION_COOKIE = 'malaz_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000; // owner decision: 30 days, renewed on each use
const MAX_WRONG_TRIES = 5; // owner decision: 5 wrong tries for a username → 5-minute pause
const PAUSE_MS = 5 * 60 * 1000;

/** Permission flag → users column. */
export const PERMISSION_COLUMNS = {
  sell: 'canSell',
  dailyClose: 'canDailyClose',
  purchase: 'canPurchase',
  addProducts: 'canAddProducts',
  return: 'canReturn',
  stockCount: 'canStockCount',
  viewCosts: 'canViewCosts',
} as const satisfies Record<Permission, keyof UserRow>;

export function permissionsOf(user: UserRow): Permissions {
  const owner = user.role === 'owner';
  return Object.fromEntries(PERMISSIONS.map((p) => [p, owner || user[PERMISSION_COLUMNS[p]]])) as Permissions;
}

function toMe(user: UserRow): Me {
  return { id: user.id, username: user.username, displayName: user.displayName, role: user.role, permissions: permissionsOf(user) };
}

/** JSON error body: a code for the app and a message to show. */
export function fail(c: Context, status: 400 | 401 | 403 | 404 | 409 | 429, error: string, message: string) {
  return c.json({ error, message }, status);
}

export const hashPassword = (password: string) => hash(password);

/** Ends every session of a user (deactivated, or password changed). */
export async function endSessionsOf(db: Db, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function setSessionCookie(c: Context, token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: env.production,
    path: '/',
    maxAge: SESSION_MS / 1000,
  });
}

const clearSessionCookie = (c: Context) => deleteCookie(c, SESSION_COOKIE, { path: '/', secure: env.production });

/** Wrong-password counter per username. Kept in memory: one server, and a restart only clears pauses early. */
function createLoginLimiter() {
  const entries = new Map<string, { wrong: number; pausedUntil: number }>();
  return {
    /** Milliseconds left in this username's pause, or 0. */
    pausedFor(username: string): number {
      const entry = entries.get(username);
      if (!entry?.pausedUntil) return 0;
      const left = entry.pausedUntil - Date.now();
      if (left > 0) return left;
      entries.delete(username); // pause over: a fresh 5 tries
      return 0;
    },
    /** Records a wrong try; returns the pause it started, or 0. */
    wrongTry(username: string): number {
      const entry = entries.get(username) ?? { wrong: 0, pausedUntil: 0 };
      entry.wrong += 1;
      if (entry.wrong >= MAX_WRONG_TRIES) entry.pausedUntil = Date.now() + PAUSE_MS;
      entries.set(username, entry);
      return entry.pausedUntil ? PAUSE_MS : 0;
    },
    clear(username: string) {
      entries.delete(username);
    },
  };
}

const pausedMessage = (ms: number) => `جربت باسورد غلط كذا مرة. استنى ${minutes(Math.ceil(ms / 60_000))} وجرّب تاني.`;

// Checked when the username doesn't exist, so a wrong username takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;

/** /api/login, /api/logout, /api/me, /api/me/password. */
export function authRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  const limiter = createLoginLimiter();

  app.post('/login', async (c) => {
    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!username || !password) return fail(c, 400, 'missing_fields', 'اكتب اسم المستخدم والباسورد.');

    const paused = limiter.pausedFor(username);
    if (paused) return fail(c, 429, 'paused', pausedMessage(paused));

    const [user] = await db.select().from(users).where(eq(users.username, username));
    const ok = user ? await verify(user.passwordHash, password) : (await verify(await (dummyHash ??= hash('not-a-user')), password), false);
    if (!user || !ok) {
      const pause = limiter.wrongTry(username);
      if (pause) return fail(c, 429, 'paused', pausedMessage(pause));
      return fail(c, 401, 'wrong_login', 'اسم المستخدم أو الباسورد غلط.');
    }
    limiter.clear(username);

    // Only told after the right password, so nobody learns which accounts exist.
    if (!user.active) return fail(c, 403, 'deactivated', 'الحساب ده متوقف. كلّم صاحب المحل.');

    await db.delete(sessions).where(lt(sessions.expiresAt, new Date())); // tidy up old sessions
    const token = randomBytes(32).toString('base64url');
    await db.insert(sessions).values({ id: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + SESSION_MS) });
    setSessionCookie(c, token);
    return c.json({ user: toMe(user) });
  });

  app.post('/logout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  app.get('/me', (c) => c.json({ user: c.get('user') }));

  // The owner changes their own password in the app (owner, 2026-12-26): the current password first, then the new one.
  // Wrong current passwords count like wrong logins (5 → 5-minute pause). This device stays logged in; every other
  // session of the owner ends. Employees' passwords are set by the owner (/api/employees/:id/password).
  app.post('/me/password', requireOwner, async (c) => {
    const me = c.get('user');
    const body = await c.req.json<Record<string, unknown>>().catch(() => null);
    const current = typeof body?.current === 'string' ? body.current : '';
    if (!current) return fail(c, 400, 'missing_fields', 'اكتب الباسورد الحالي.');
    const problem = passwordProblem(body?.password);
    if (problem) return fail(c, 400, 'weak_password', problem);

    const paused = limiter.pausedFor(me.username);
    if (paused) return fail(c, 429, 'paused', pausedMessage(paused));
    const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, me.id));
    if (!row || !(await verify(row.passwordHash, current))) {
      const pause = limiter.wrongTry(me.username);
      if (pause) return fail(c, 429, 'paused', pausedMessage(pause));
      return fail(c, 400, 'wrong_current', 'الباسورد الحالي غلط.');
    }
    limiter.clear(me.username);

    const thisSession = hashToken(getCookie(c, SESSION_COOKIE)!); // requireLogin already checked it
    const passwordHash = await hashPassword(body!.password as string);
    await db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, me.id));
      await tx.delete(sessions).where(and(eq(sessions.userId, me.id), ne(sessions.id, thisSession)));
    });
    return c.json({ ok: true });
  });

  return app;
}

/** Every /api route except the public ones needs a live session of an active user. Renews the session. */
export function requireLogin(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) return fail(c, 401, 'not_logged_in', 'لازم تسجّل دخول الأول.');

    const id = hashToken(token);
    const [row] = await db
      .select({ expiresAt: sessions.expiresAt, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.id, id));

    if (!row || row.expiresAt <= new Date()) {
      if (row) await db.delete(sessions).where(eq(sessions.id, id));
      clearSessionCookie(c);
      return fail(c, 401, 'not_logged_in', 'الجلسة خلصت. سجّل دخول تاني.');
    }
    if (!row.user.active) {
      // Owner decision: a deactivated user is logged out at their next action.
      await endSessionsOf(db, row.user.id);
      clearSessionCookie(c);
      return fail(c, 401, 'deactivated', 'الحساب ده اتوقف. كلّم صاحب المحل.');
    }

    await db.update(sessions).set({ expiresAt: new Date(Date.now() + SESSION_MS) }).where(eq(sessions.id, id));
    setSessionCookie(c, token);
    c.set('user', toMe(row.user));
    await next();
  };
}

export const requireOwner: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('user').role !== 'owner') return fail(c, 403, 'forbidden', 'الحتة دي لصاحب المحل بس.');
  await next();
};

/** For later blocks: e.g. requirePermission('purchase') on the purchase routes. */
export function requirePermission(permission: Permission): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!can(c.get('user'), permission)) return fail(c, 403, 'forbidden', 'مش مسموحلك تعمل ده. كلّم صاحب المحل.');
    await next();
  };
}
