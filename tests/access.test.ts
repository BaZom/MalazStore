// Block 01 "done when": login, wrong password (and the 5-try pause), deactivated user refused,
// employee cannot reach owner-only APIs or see costs. Users from the December story (seed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { resetPassword } from '../src/server/db/reset-password.ts';
import { products, sessions, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { hideCosts } from '../src/server/costs.ts';
import type { Employee, Me } from '../src/shared/permissions.ts';
import { clearTables, connectTestDb } from './test-db.ts';

const PASSWORD = 'test-password';
const DAY = 24 * 60 * 60 * 1000;
const db = connectTestDb();
const app = createApp(db);

/** Logs in; returns the response and the Cookie header to send next. */
async function login(username: string, password = PASSWORD) {
  const res = await app.request('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const token = /malaz_session=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  return { res, cookie: token ? `malaz_session=${token}` : '' };
}

function call(cookie: string, path: string, method = 'GET', body?: unknown) {
  return app.request(path, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function me(cookie: string) {
  const res = await call(cookie, '/api/me');
  return { status: res.status, user: res.ok ? ((await res.json()) as { user: Me }).user : null };
}

beforeAll(async () => {
  await clearTables(db);
  await seed(db, PASSWORD);
});

afterAll(async () => {
  await db.$client.end();
});

describe('login and sessions', () => {
  it('logs in with an httpOnly cookie, /api/me returns the user, logout ends the session', async () => {
    const { res, cookie } = await login('ahmed');
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie')!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Max-Age=2592000/); // 30 days

    const { user } = await me(cookie);
    expect(user).toMatchObject({ username: 'ahmed', displayName: 'أحمد محمد', role: 'employee' });
    expect(user!.permissions).toMatchObject({ sell: true, dailyClose: true, purchase: false, viewCosts: false });

    // Only a hash of the token is stored.
    const token = cookie.split('=')[1]!;
    expect(await db.select().from(sessions).where(eq(sessions.id, token))).toHaveLength(0);

    expect((await call(cookie, '/api/logout', 'POST')).status).toBe(200);
    expect((await me(cookie)).status).toBe(401);
  });

  it('refuses requests without a session', async () => {
    expect((await app.request('/api/me')).status).toBe(401);
    expect((await app.request('/api/employees')).status).toBe(401);
    expect((await app.request('/api/health')).status).toBe(200);
  });

  it('renews the session on each use (30 days) and refuses an expired one', async () => {
    const { cookie } = await login('ahmed');
    const [ahmed] = await db.select().from(users).where(eq(users.username, 'ahmed'));
    await db.update(sessions).set({ expiresAt: new Date(Date.now() + DAY) }).where(eq(sessions.userId, ahmed!.id));

    expect((await me(cookie)).status).toBe(200);
    const [renewed] = await db.select().from(sessions).where(eq(sessions.userId, ahmed!.id));
    expect(renewed!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * DAY);

    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, ahmed!.id));
    expect((await me(cookie)).status).toBe(401);
  });

  it('refuses a wrong password, and pauses the username after 5 wrong tries even with the right one', async () => {
    const first = await login('mohamed', 'wrong-password');
    expect(first.res.status).toBe(401);
    expect(first.cookie).toBe('');
    expect(((await first.res.json()) as { message: string }).message).toBe('اسم المستخدم أو الباسورد غلط.');

    for (let i = 2; i <= 4; i++) expect((await login('mohamed', 'wrong-password')).res.status).toBe(401);
    expect((await login('mohamed', 'wrong-password')).res.status).toBe(429); // 5th: pause starts

    const sixth = await login('mohamed'); // right password, still paused
    expect(sixth.res.status).toBe(429);
    expect(sixth.cookie).toBe('');
    expect(((await sixth.res.json()) as { message: string }).message).toContain('5 دقايق');

    // Other usernames are not affected.
    expect((await login('ahmed')).res.status).toBe(200);
  });
});

describe('employees (owner only)', () => {
  it('gives an employee 403 on employee management, and lets the owner in', async () => {
    const ahmed = (await login('ahmed')).cookie;
    expect((await call(ahmed, '/api/employees')).status).toBe(403);
    expect((await call(ahmed, '/api/employees', 'POST', { username: 'x1', displayName: 'x', password: '12345678' })).status).toBe(403);
    const [mohamed] = await db.select().from(users).where(eq(users.username, 'mohamed'));
    expect((await call(ahmed, `/api/employees/${mohamed!.id}`, 'PATCH', { active: false })).status).toBe(403);
    expect((await call(ahmed, `/api/employees/${mohamed!.id}/password`, 'POST', { password: '12345678' })).status).toBe(403);

    const owner = (await login('owner')).cookie;
    const res = await call(owner, '/api/employees');
    expect(res.status).toBe(200);
    const { employees } = (await res.json()) as { employees: Employee[] };
    expect(employees.map((e) => e.username)).toEqual(['ahmed', 'mohamed']);
  });

  it('never creates an owner or touches the owner account', async () => {
    const owner = (await login('owner')).cookie;
    const res = await call(owner, '/api/employees', 'POST', { username: 'sara', displayName: 'سارة', password: '12345678', role: 'owner' });
    expect(res.status).toBe(201);
    const [sara] = await db.select().from(users).where(eq(users.username, 'sara'));
    expect(sara!.role).toBe('employee');

    const [ownerRow] = await db.select().from(users).where(eq(users.username, 'owner'));
    expect((await call(owner, `/api/employees/${ownerRow!.id}`, 'PATCH', { active: false })).status).toBe(404);
    expect((await call(owner, `/api/employees/${ownerRow!.id}/password`, 'POST', { password: '12345678' })).status).toBe(404);
  });

  it('refuses a password shorter than 8 characters (create and reset); a reset ends old sessions', async () => {
    const owner = (await login('owner')).cookie;
    const short = await call(owner, '/api/employees', 'POST', { username: 'omar', displayName: 'عمر', password: '1234567' });
    expect(short.status).toBe(400);
    expect(((await short.json()) as { error: string }).error).toBe('weak_password');

    const [mohamed] = await db.select().from(users).where(eq(users.username, 'mohamed'));
    expect((await call(owner, `/api/employees/${mohamed!.id}/password`, 'POST', { password: 'short' })).status).toBe(400);

    const [ahmed] = await db.select().from(users).where(eq(users.username, 'ahmed'));
    const ahmedCookie = (await login('ahmed')).cookie;
    expect((await call(owner, `/api/employees/${ahmed!.id}/password`, 'POST', { password: 'new-pass-8' })).status).toBe(200);
    expect((await me(ahmedCookie)).status).toBe(401);
    expect((await login('ahmed', PASSWORD)).res.status).toBe(401);
    expect((await login('ahmed', 'new-pass-8')).res.status).toBe(200);
  });

  it('refuses a deactivated user at login and at the next request; reactivating lets them back in', async () => {
    const owner = (await login('owner')).cookie;
    const created = await call(owner, '/api/employees', 'POST', {
      username: 'Khaled ', // stored trimmed and lower-case
      displayName: 'خالد',
      password: 'khaled-pass',
      permissions: { sell: true, purchase: true },
    });
    const { employee } = (await created.json()) as { employee: Employee };
    expect(employee).toMatchObject({ username: 'khaled', active: true });
    expect(employee.permissions).toMatchObject({ sell: true, dailyClose: true, purchase: true, viewCosts: false });

    const khaled = (await login('khaled', 'khaled-pass')).cookie;
    expect((await me(khaled)).status).toBe(200);

    const off = await call(owner, `/api/employees/${employee.id}`, 'PATCH', { active: false });
    expect(off.status).toBe(200);
    expect((await me(khaled)).status).toBe(401);

    const again = await login('khaled', 'khaled-pass');
    expect(again.res.status).toBe(403);
    expect(again.cookie).toBe('');

    // Deactivated while logged in, even if the session row is still there.
    await call(owner, `/api/employees/${employee.id}`, 'PATCH', { active: true });
    const back = (await login('khaled', 'khaled-pass')).cookie;
    expect((await me(back)).status).toBe(200);
    await db.update(users).set({ active: false }).where(eq(users.id, employee.id));
    const res = await call(back, '/api/me');
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toBe('deactivated');
    expect(await db.select().from(sessions).where(eq(sessions.userId, employee.id))).toHaveLength(0);
  });

  it('edits display name and permissions', async () => {
    const owner = (await login('owner')).cookie;
    const [mohamed] = await db.select().from(users).where(eq(users.username, 'mohamed'));
    const res = await call(owner, `/api/employees/${mohamed!.id}`, 'PATCH', {
      displayName: 'محمد عمر علي',
      permissions: { stockCount: true, dailyClose: false },
    });
    expect(res.status).toBe(200);
    const { employee } = (await res.json()) as { employee: Employee };
    expect(employee.displayName).toBe('محمد عمر علي');
    expect(employee.permissions).toMatchObject({ sell: true, dailyClose: false, stockCount: true });
    expect((await call(owner, `/api/employees/${mohamed!.id}`, 'PATCH', { permissions: { sell: 'yes' } })).status).toBe(400);
  });
});

describe("owner's forgotten password (server command)", () => {
  it('sets a new password (at least 8 characters) and ends the old sessions', async () => {
    const old = (await login('owner')).cookie;
    await expect(resetPassword(db, 'owner', 'short')).rejects.toThrow();
    await resetPassword(db, 'owner', 'owner-new-pass');
    expect((await me(old)).status).toBe(401);
    expect((await login('owner', 'owner-new-pass')).res.status).toBe(200);
    await resetPassword(db, 'owner', PASSWORD); // back, for the tests below
  });
});

describe('costs', () => {
  it('hides cost fields from an employee without can_view_costs, shows them to the owner', async () => {
    const [product] = await db.select().from(products).where(eq(products.name, 'Oral-B iO9'));
    const ahmed = (await me((await login('ahmed', 'new-pass-8')).cookie)).user!;
    const owner = (await me((await login('owner')).cookie)).user!;

    const forAhmed = hideCosts(ahmed, product!);
    expect(forAhmed).not.toHaveProperty('avgCost');
    expect(forAhmed).not.toHaveProperty('lastCost');
    expect(forAhmed).toMatchObject({ name: 'Oral-B iO9', defaultPrice: 120_000 });

    expect(hideCosts(owner, product!)).toHaveProperty('avgCost');
    expect(hideCosts({ ...ahmed, permissions: { ...ahmed.permissions, viewCosts: true } }, product!)).toHaveProperty('avgCost');
  });
});

describe('owner changes their own password (owner, 2026-12-26)', () => {
  it('needs the current password, keeps this device, logs out the others; employees are refused', async () => {
    await resetPassword(db, 'ahmed', PASSWORD); // an earlier test changed it
    const ahmed = await login('ahmed');
    expect(ahmed.res.status).toBe(200);
    expect((await call(ahmed.cookie, '/api/me/password', 'POST', { current: PASSWORD, password: 'new-password-1' })).status).toBe(403);

    const phone = await login('owner');
    const pc = await login('owner');
    expect((await call(phone.cookie, '/api/me/password', 'POST', { password: 'new-password-1' })).status).toBe(400);
    const wrong = await call(phone.cookie, '/api/me/password', 'POST', { current: 'not-the-password', password: 'new-password-1' });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as { error: string }).error).toBe('wrong_current');
    expect((await call(phone.cookie, '/api/me/password', 'POST', { current: PASSWORD, password: 'short' })).status).toBe(400);

    expect((await call(phone.cookie, '/api/me/password', 'POST', { current: PASSWORD, password: 'new-password-1' })).status).toBe(200);
    expect((await me(phone.cookie)).status).toBe(200); // this device stays in
    expect((await me(pc.cookie)).status).toBe(401); // the other device is out
    expect((await me(ahmed.cookie)).status).toBe(200); // other users untouched
    expect((await login('owner')).res.status).toBe(401); // old password no longer works
    expect((await login('owner', 'new-password-1')).res.status).toBe(200);
  });
});
