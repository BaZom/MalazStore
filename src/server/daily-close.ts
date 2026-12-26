// Daily close (block 04; BUILD_PLAN.md §2 "Cash"). One function computes a Cairo day's drawer numbers for
// the close, its preview and the owner home: opening float = the latest earlier close's float left (the very
// first close: typed in, decision 1) + cash sales of that day (by the Cairo day of the sale time, decision 8)
// − refunds paid from the drawer that day (block 05: by the Cairo day of the return, decision 8) − cash paid from the drawer that day: what was paid when buying on purchases
// dated that day (cancelled ones too: the cash left the drawer; owner adjustments 2026-12-23, items 12–13)
// and supplier payments made from the drawer that day.
// Owner + employees with "يقفل اليوم" (decision 15). A close is never edited (decision 19); a skipped day is
// allowed (16) but offered first when it moved cash (owner, E17); an earlier day than the latest close is
// refused (21); the second of two closers sees the first one's close (20).
import { Hono, type Context } from 'hono';
import { and, desc, eq, lt, sql, type AnyColumn } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { dailyCloses, purchases, returns, sales, supplierPayments, users } from './db/schema.ts';
import { fail, requirePermission, type AppEnv } from './auth.ts';
import { isPiasters, optionalText, readBody, type Tx } from './body.ts';
import { cairoToday, isDayText } from '../shared/purchasing.ts';
import { cairoHour, CLOSE_DAY_STARTS_AT, CLOSE_REASON_MAX, shiftDay, type DailyClosePreview, type DailyCloseView, type DrawerNumbers } from '../shared/sales.ts';
import { formatMoney } from '../shared/money.ts';

const dayFormat = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "2026-12-05" → "5 ديسمبر 2026". */
const dayMonthText = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`));

/** `column` (a time) falls on this Cairo day. A range, so the index on the column is used. */
export const onCairoDay = (column: AnyColumn, day: string) =>
  sql`(${column} >= (${day}::date)::timestamp at time zone 'Africa/Cairo' and ${column} < ((${day}::date + 1)::timestamp at time zone 'Africa/Cairo'))`;

/** The drawer numbers of a Cairo day. `openingFloat` is used only when there is no earlier close (first close ever). */
export async function drawerNumbers(db: Db | Tx, day: string, openingFloat: number | null = null): Promise<DrawerNumbers> {
  const [earlier] = await db.select({ floatLeft: dailyCloses.floatLeft }).from(dailyCloses).where(lt(dailyCloses.day, day)).orderBy(desc(dailyCloses.day)).limit(1);
  const [sold] = await db
    .select({ total: sql<string>`coalesce(sum(${sales.total}), 0)::bigint`, count: sql<number>`count(*)::int` })
    .from(sales)
    .where(onCairoDay(sales.createdAt, day));
  const [bought] = await db
    .select({ total: sql<string>`coalesce(sum(${purchases.paidNow}), 0)::bigint` })
    .from(purchases)
    .where(and(eq(purchases.paidFrom, 'drawer'), eq(purchases.purchasedOn, day)));
  const [paid] = await db
    .select({ total: sql<string>`coalesce(sum(${supplierPayments.amount}), 0)::bigint` })
    .from(supplierPayments)
    .where(and(eq(supplierPayments.paidFrom, 'drawer'), eq(supplierPayments.paidOn, day)));
  const [refunded] = await db
    .select({ total: sql<string>`coalesce(sum(${returns.total}), 0)::bigint` })
    .from(returns)
    .where(and(eq(returns.refundFrom, 'drawer'), onCairoDay(returns.createdAt, day)));

  const float = earlier ? earlier.floatLeft : openingFloat;
  const cashSales = Number(sold!.total);
  const cashRefunds = Number(refunded!.total); // returns refunded from the drawer ("من برا الدرج" doesn't count)
  const cashOut = Number(bought!.total) + Number(paid!.total);
  return {
    day,
    openingFloat: float,
    cashSales,
    saleCount: sold!.count,
    cashRefunds,
    cashOut,
    expected: float === null ? null : float + cashSales - cashRefunds - cashOut,
  };
}

/** A day's saved close, or null. */
export async function loadClose(db: Db | Tx, day: string): Promise<DailyCloseView | null> {
  const [row] = await db
    .select({ close: dailyCloses, closedByName: users.displayName })
    .from(dailyCloses)
    .innerJoin(users, eq(users.id, dailyCloses.closedBy))
    .where(eq(dailyCloses.day, day));
  if (!row) return null;
  const { closedBy: _, closedAt, ...c } = row.close;
  return { ...c, difference: c.counted - c.expected, handOver: c.counted - c.floatLeft, closedByName: row.closedByName, closedAt: closedAt.toISOString() };
}

async function latestClosedDay(db: Db | Tx): Promise<string | null> {
  const [last] = await db.select({ day: dailyCloses.day }).from(dailyCloses).orderBy(desc(dailyCloses.day)).limit(1);
  return last?.day ?? null;
}

/** Decision 17: today in Cairo; before 06:00 yesterday instead, while yesterday isn't closed (and may still be). */
export function defaultCloseDay(latest: string | null, now = new Date()): string {
  const today = cairoToday(now);
  const yesterday = shiftDay(today, -1);
  if (cairoHour(now) < CLOSE_DAY_STARTS_AT && (latest === null || latest < yesterday)) return yesterday;
  return today;
}

/**
 * Owner decision E17 (2026-12-23): the oldest day after the latest close, and before `before`, that moved cash
 * (a sale, money paid from the drawer when buying, a supplier payment from the drawer, or a refund from the
 * drawer; block 05), or null. The close
 * screen offers it first, so every day's cash is counted in its own close.
 */
export async function oldestOpenDay(db: Db | Tx, latest: string | null, before: string): Promise<string | null> {
  const result = await db.execute<{ day: string | null }>(sql`
    select min(d)::text as day from (
      select (${sales.createdAt} at time zone 'Africa/Cairo')::date as d from ${sales}
      union all select ${purchases.purchasedOn} from ${purchases} where ${purchases.paidFrom} = 'drawer' and ${purchases.paidNow} > 0
      union all select ${supplierPayments.paidOn} from ${supplierPayments} where ${supplierPayments.paidFrom} = 'drawer'
      union all select (${returns.createdAt} at time zone 'Africa/Cairo')::date from ${returns} where ${returns.refundFrom} = 'drawer' and ${returns.total} > 0
    ) moved
    where d < ${before}::date and (${latest}::date is null or d > ${latest}::date)`);
  return result.rows[0]?.day ?? null;
}

/** Why a day can't be closed, or null (an already closed day is answered with its close instead). */
function blockedReason(day: string, today: string, latest: string | null): string | null {
  if (day > today) return 'اليوم ده لسه مجاش.';
  if (latest !== null && day < latest) return `مينفعش نقفل يوم قبل آخر يوم اتقفل (${dayMonthText(latest)}).`;
  return null;
}

export function dailyCloseRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requirePermission('dailyClose'));

  app.get('/', async (c) => {
    const asked = c.req.query('day');
    if (asked !== undefined && !isDayText(asked)) return fail(c, 400, 'invalid_date', 'التاريخ مش مظبوط.');
    const today = cairoToday();
    const latest = await latestClosedDay(db);
    const usual = defaultCloseDay(latest);
    const day = asked ?? (await oldestOpenDay(db, latest, usual)) ?? usual;
    if (day > today) return fail(c, 400, 'future_date', 'اليوم ده لسه مجاش.');
    const preview: DailyClosePreview = {
      day,
      today,
      latestClosedDay: latest,
      numbers: await drawerNumbers(db, day),
      close: await loadClose(db, day),
      blocked: blockedReason(day, today, latest),
    };
    return c.json(preview);
  });

  app.post('/', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body || !isDayText(body.day)) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const day = body.day;
    if (!isPiasters(body.counted)) return fail(c, 400, 'invalid_counted', 'اكتب عدّيت كام في الدرج (صفر أو أكتر).');
    if (!isPiasters(body.floatLeft)) return fail(c, 400, 'invalid_float', 'اكتب الفكة اللي هتسيبها لبكرة (صفر أو أكتر).');
    const counted = body.counted;
    const floatLeft = body.floatLeft;
    if (floatLeft > counted) return fail(c, 400, 'float_too_big', 'الفكة اللي هتسيبها أكتر من اللي في الدرج.');
    const reason = optionalText(body.reason, CLOSE_REASON_MAX);
    if (reason === 'invalid') return fail(c, 400, 'invalid_reason', `السبب لحد ${CLOSE_REASON_MAX} حرف.`);
    if (body.openingFloat !== undefined && body.openingFloat !== null && !isPiasters(body.openingFloat)) {
      return fail(c, 400, 'invalid_opening_float', 'اكتب الفكة اللي كانت في الدرج أول اليوم (صفر أو أكتر).');
    }
    const typedFloat = (body.openingFloat as number | null | undefined) ?? null;
    const today = cairoToday();

    type Outcome =
      | { kind: 'saved' | 'already' }
      | { kind: 'error'; status: 400 | 409; code: string; message: string; numbers?: DrawerNumbers };
    const outcome = await db.transaction(async (tx): Promise<Outcome> => {
      // One close at a time, so the float and the "latest close" rule hold even when two people close at once.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('malaz:daily_close'))`);
      if (await loadClose(tx, day)) return { kind: 'already' };
      const latest = await latestClosedDay(tx);
      const blocked = blockedReason(day, today, latest);
      if (blocked) return { kind: 'error', status: day > today ? 400 : 409, code: day > today ? 'future_date' : 'before_last_close', message: blocked };
      const numbers = await drawerNumbers(tx, day, typedFloat);
      if (numbers.openingFloat === null || numbers.expected === null) {
        return { kind: 'error', status: 400, code: 'missing_opening_float', message: 'ده أول قفل: اكتب الفكة اللي كانت في الدرج أول اليوم.' };
      }
      if (counted !== numbers.expected && !reason) {
        return {
          kind: 'error',
          status: 400,
          code: 'reason_required',
          message: `المفروض في الدرج ${formatMoney(numbers.expected)} وانت عدّيت ${formatMoney(counted)}. اكتب سبب الفرق.`,
          numbers,
        };
      }
      await tx.insert(dailyCloses).values({
        day,
        openingFloat: numbers.openingFloat,
        cashSales: numbers.cashSales,
        cashRefunds: numbers.cashRefunds,
        cashOut: numbers.cashOut,
        expected: numbers.expected,
        counted,
        reason,
        floatLeft,
        closedBy: user.id,
      });
      return { kind: 'saved' };
    });

    if (outcome.kind === 'error') return sendError(c, outcome.status, outcome.code, outcome.message, outcome.numbers);
    const close = (await loadClose(db, day))!;
    if (outcome.kind === 'already') {
      return c.json({ error: 'already_closed', message: `اليوم ده اتقفل قبل كده (${close.closedByName}).`, close }, 409);
    }
    return c.json({ close }, 201);
  });

  return app;
}

/** An error with the fresh numbers, so the screen can show what changed (e.g. a sale arrived meanwhile). */
function sendError(c: Context, status: 400 | 409, error: string, message: string, numbers?: DrawerNumbers) {
  return c.json({ error, message, ...(numbers ? { numbers } : {}) }, status);
}
