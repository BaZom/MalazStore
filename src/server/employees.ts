// Owner-only: employee accounts and their permissions. Never deletes (history keeps who did what),
// never creates an owner and never changes a role (one owner account in v1).
import { Hono, type Context } from 'hono';
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { users } from './db/schema.ts';
import { endSessionsOf, fail, hashPassword, PERMISSION_COLUMNS, permissionsOf, requireOwner, type AppEnv } from './auth.ts';
import { passwordProblem, PERMISSIONS, type Employee } from '../shared/permissions.ts';

type UserRow = typeof users.$inferSelect;
type Body = Record<string, unknown>;
type PermissionColumns = Partial<Record<(typeof PERMISSION_COLUMNS)[keyof typeof PERMISSION_COLUMNS], boolean>>;

const USERNAME = /^[a-z0-9._-]{2,30}$/;

const toEmployee = (u: UserRow): Employee => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  active: u.active,
  permissions: permissionsOf(u),
});

async function readBody(c: Context): Promise<Body | null> {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Body) : null;
}

/** `permissions: { sell: true, … }` → column values. Unknown keys are ignored; non-true/false values are refused. */
function readPermissions(value: unknown): PermissionColumns | 'invalid' {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object') return 'invalid';
  const input = value as Body;
  const out: PermissionColumns = {};
  for (const p of PERMISSIONS) {
    if (input[p] === undefined) continue;
    if (typeof input[p] !== 'boolean') return 'invalid';
    out[PERMISSION_COLUMNS[p]] = input[p];
  }
  return out;
}

/** Trimmed display name, or null when missing/too long. */
function readDisplayName(value: unknown): string | null {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 60 ? name : null;
}

const badName = (c: Context) => fail(c, 400, 'invalid_name', 'اكتب اسم الموظف (لحد 60 حرف).');
const badPermissions = (c: Context) => fail(c, 400, 'invalid_permissions', 'الصلاحيات مش مظبوطة.');
const notFound = (c: Context) => fail(c, 404, 'not_found', 'الموظف ده مش موجود.');

export function employeeRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requireOwner);

  async function findEmployee(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const [row] = await db.select().from(users).where(and(eq(users.id, id), eq(users.role, 'employee')));
    return row;
  }

  app.get('/', async (c) => {
    const rows = await db.select().from(users).where(eq(users.role, 'employee')).orderBy(asc(users.createdAt));
    return c.json({ employees: rows.map(toEmployee) });
  });

  app.post('/', async (c) => {
    const body = await readBody(c);
    if (!body) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');

    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!USERNAME.test(username)) {
      return fail(c, 400, 'invalid_username', 'اسم المستخدم من 2 لـ 30 حرف إنجليزي صغير أو أرقام (ممكن . _ -).');
    }
    const displayName = readDisplayName(body.displayName);
    if (!displayName) return badName(c);
    const problem = passwordProblem(body.password);
    if (problem) return fail(c, 400, 'weak_password', problem);
    const permissions = readPermissions(body.permissions);
    if (permissions === 'invalid') return badPermissions(c);

    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
    if (taken) return fail(c, 409, 'username_taken', 'اسم المستخدم ده موجود قبل كده. اختار اسم تاني.');

    const [created] = await db
      .insert(users)
      .values({ username, displayName, passwordHash: await hashPassword(body.password as string), role: 'employee', ...permissions })
      .returning();
    return c.json({ employee: toEmployee(created!) }, 201);
  });

  // Display name, permissions, and active (deactivate / reactivate).
  app.patch('/:id', async (c) => {
    const employee = await findEmployee(c.req.param('id'));
    if (!employee) return notFound(c);
    const body = await readBody(c);
    if (!body) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');

    const changes: Partial<UserRow> = {};
    if (body.displayName !== undefined) {
      const displayName = readDisplayName(body.displayName);
      if (!displayName) return badName(c);
      changes.displayName = displayName;
    }
    const permissions = readPermissions(body.permissions);
    if (permissions === 'invalid') return badPermissions(c);
    Object.assign(changes, permissions);
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
      changes.active = body.active;
    }

    let updated = employee;
    if (Object.keys(changes).length > 0) {
      [updated] = (await db.update(users).set(changes).where(eq(users.id, employee.id)).returning()) as [UserRow];
    }
    if (changes.active === false) await endSessionsOf(db, employee.id); // logged out right away
    return c.json({ employee: toEmployee(updated) });
  });

  // The owner sets a new password for an employee who forgot theirs.
  app.post('/:id/password', async (c) => {
    const employee = await findEmployee(c.req.param('id'));
    if (!employee) return notFound(c);
    const body = await readBody(c);
    const problem = passwordProblem(body?.password);
    if (problem) return fail(c, 400, 'weak_password', problem);

    await db.update(users).set({ passwordHash: await hashPassword(body!.password as string) }).where(eq(users.id, employee.id));
    await endSessionsOf(db, employee.id); // the old password's sessions end
    return c.json({ ok: true });
  });

  return app;
}
