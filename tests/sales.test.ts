// Block 04a "done when" (December story, BUILD_PLAN.md §4): S-0001 by أحمد, iO9 2 × 1,100, cash 2,200 →
// iO9 stock 3, cost snapshot 1,900, flagged below the selling price 1,200 (no minimum price since the owner's
// adjustments of 2026-12-23; before, 1,100 was above the 1,050 minimum: no flags), iO9 price still 1,200; close on 5 Dec: 500 + 2,200 = 2,700
// expected, 2,700 counted → difference 0, hand over 2,200, leave 500; a sale sent twice saves once;
// sales below the selling price in force (owner adjustments 2026-12-23: no minimum price) and past stock are
// saved and flagged; two sales of the last piece at once are both saved (stock −1, no lost update); employees
// never get costs.
// Block 04b: the owner sends a deactivated employee's unsent sale under the employee's name (soldBy); employees
// can't. (A sale timed before an owner price change is compared with the old price: tests/credit.test.ts.)
//
// Dates are relative to the day the tests run: "3 Dec" and "5 Dec" = today.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { priceHistory, products, saleLines, sales, stockMovements, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { defaultCloseDay, drawerNumbers, oldestOpenDay } from '../src/server/daily-close.ts';
import { cairoToday, type HomeSummary, type ProductMovement } from '../src/shared/purchasing.ts';
import { shiftDay, type DailyClosePreview, type DailyCloseView, type SaleSaved, type SaleView, type TodaySales } from '../src/shared/sales.ts';
import { clearTables, connectTestDb } from './test-db.ts';

const PASSWORD = 'test-password';
const db = connectTestDb();
const app = createApp(db);

async function login(username: string) {
  const res = await app.request('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  const token = /malaz_session=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  return `malaz_session=${token}`;
}

function call(cookie: string, path: string, method = 'GET', body?: unknown) {
  return app.request(path, {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const json = async <T>(res: Response) => (await res.json()) as T;
const EGP = (pounds: number) => pounds * 100;
const TODAY = cairoToday();
const YESTERDAY = shiftDay(TODAY, -1);

let owner: string;
let ahmed: string; // employee: sell + daily close (the defaults), no costs
let mohamed: string; // employee: sell + daily close
const id: Record<string, string> = {};

async function setup() {
  await clearTables(db);
  await seed(db, PASSWORD);
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
  for (const p of await db.select().from(products)) id[p.name] = p.id;
  for (const s of await db.select().from(suppliers)) id[s.name] = s.id;
}

async function product(name: string) {
  const [row] = await db.select().from(products).where(eq(products.name, name));
  return row!;
}

type Line = { productId: string; qty: number; unitPrice: number };

/** A sale body as the sell screen sends it (line ids made on the device). */
function saleBody(lines: Line[], cashReceived: number, extra: Record<string, unknown> = {}) {
  return { id: randomUUID(), createdAt: new Date().toISOString(), cashReceived, lines: lines.map((l) => ({ id: randomUUID(), ...l })), ...extra };
}

const sell = (cookie: string, body: unknown) => call(cookie, '/api/sales', 'POST', body);

function buy(lines: { productId: string; qty: number; unitCost: number }[], extra: Record<string, unknown> = {}) {
  return call(owner, '/api/purchases', 'POST', { id: randomUUID(), supplierId: id['النيل للإلكترونيات'], paidFrom: 'outside', lines, ...extra });
}

const preview = async (cookie: string, day: string) => json<DailyClosePreview>(await call(cookie, `/api/daily-close?day=${day}`));

afterAll(async () => {
  await db.$client.end();
});

describe('December story: S-0001 and the 5 Dec close', () => {
  let s1: SaleView;
  let s1Body: ReturnType<typeof saleBody>;

  beforeAll(async () => {
    await setup();
    // 30 Nov shelf stock and P-0003 (block 03's story): iO9 5 × 950, Ugreen 45, Braun 2.
    await buy([{ productId: id['Ugreen Tracker']!, qty: 35, unitCost: EGP(120) }], { purchasedOn: shiftDay(TODAY, -5) });
    await buy([{ productId: id['Braun Thermoscan 7']!, qty: 2, unitCost: EGP(550) }], { purchasedOn: shiftDay(TODAY, -5) });
    await buy([
      { productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) },
      { productId: id['Ugreen Tracker']!, qty: 10, unitCost: EGP(120) },
    ]);
  });

  it('S-0001 by أحمد: iO9 2 × 1,100, cash 2,200 → stock 3, cost snapshot 1,900, flagged below 1,200, price untouched (sent twice at once: saved once)', async () => {
    const io9Before = await product('Oral-B iO9');
    const historyBefore = await db.select().from(priceHistory).where(eq(priceHistory.productId, io9Before.id));
    s1Body = saleBody([{ productId: id['Oral-B iO9']!, qty: 2, unitPrice: EGP(1_100) }], EGP(2_200));

    const [a, b] = await Promise.all([sell(ahmed, s1Body), sell(ahmed, s1Body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const saved = await json<SaleSaved>(a.status === 201 ? a : b);
    s1 = saved.sale;
    expect(s1).toMatchObject({ id: s1Body.id, number: 1, total: EGP(2_200), cashReceived: EGP(2_200), createdByName: 'أحمد محمد' });
    expect(s1.lines).toHaveLength(1);
    expect(s1.lines[0]).toMatchObject({ productName: 'Oral-B iO9', qty: 2, unitPrice: EGP(1_100), listPrice: EGP(1_200), onHand: 3, belowListPrice: true, stockWentNegative: false });
    expect(saved.products).toEqual([{ id: id['Oral-B iO9'], onHand: 3 }]);

    expect(await db.select().from(sales)).toHaveLength(1);
    const io9 = await product('Oral-B iO9');
    expect(io9).toMatchObject({ onHand: 3, defaultPrice: EGP(1_200), avgCost: EGP(950) });
    expect(await db.select().from(priceHistory).where(eq(priceHistory.productId, io9.id))).toHaveLength(historyBefore.length);

    const [line] = await db.select().from(saleLines).where(eq(saleLines.saleId, s1.id));
    expect(line).toMatchObject({ unitCost: EGP(950), onHandBefore: 5, listPrice: EGP(1_200), belowListPrice: true, stockWentNegative: false });
    expect(line!.qty * line!.unitCost).toBe(EGP(1_900)); // cost of goods
    const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.productId, io9.id), eq(stockMovements.type, 'sale')));
    expect(moves.map((m) => [m.qtyDelta, m.unitCost, m.sourceId])).toEqual([[-2, EGP(950), line!.id]]);

    // Product page movements show the S-number; homes show today's sales.
    const detail = await json<{ movements: ProductMovement[] }>(await call(ahmed, `/api/products/${io9.id}`));
    expect(detail.movements[0]).toMatchObject({ kind: 'sale', qty: -2, saleId: s1.id, saleNumber: 1, purchaseNumber: null });
    const home = await json<HomeSummary>(await call(owner, '/api/home'));
    expect(home.today).toEqual({ count: 1, total: EGP(2_200) });
    expect(home.operations[0]).toMatchObject({ kind: 'sale', number: 1, byName: 'أحمد محمد', names: ['Oral-B iO9'], pieces: 2, total: EGP(2_200), flagged: true });
    expect(home.drawer).toMatchObject({ day: TODAY, openingFloat: null, cashSales: EGP(2_200), saleCount: 1, cashOut: 0, expected: null, closed: null });
    expect(await json<TodaySales>(await call(ahmed, '/api/home/mine'))).toEqual({ count: 1, total: EGP(2_200) });
    expect(await json<TodaySales>(await call(mohamed, '/api/home/mine'))).toEqual({ count: 0, total: 0 });
  });

  it('employees get no cost fields; the owner does; others can not open أحمد’s sale; no "sell" → 403', async () => {
    const mine = await json<{ sale: Record<string, unknown> & { lines: Record<string, unknown>[] } }>(await call(ahmed, `/api/sales/${s1.id}`));
    expect(mine.sale).not.toHaveProperty('costTotal');
    expect(mine.sale.lines[0]).not.toHaveProperty('unitCost');
    expect(JSON.stringify(mine)).not.toMatch(/cost|profit/i);

    const again = await json<SaleSaved>(await sell(ahmed, s1Body)); // POST answers too
    expect(JSON.stringify(again)).not.toMatch(/cost|profit/i);

    const theOwner = await json<{ sale: SaleView }>(await call(owner, `/api/sales/${s1.id}`));
    expect(theOwner.sale.costTotal).toBe(EGP(1_900));
    expect(theOwner.sale.lines[0]!.unitCost).toBe(EGP(950));

    expect((await call(mohamed, `/api/sales/${s1.id}`)).status).toBe(404);

    await db.update(users).set({ canSell: false }).where(eq(users.username, 'mohamed'));
    expect((await sell(mohamed, saleBody([{ productId: id['Ugreen Tracker']!, qty: 1, unitPrice: EGP(200) }], EGP(200)))).status).toBe(403);
    expect((await call(mohamed, `/api/sales/${s1.id}`)).status).toBe(403);
    await db.update(users).set({ canSell: true }).where(eq(users.username, 'mohamed'));
  });

  it('the same sale sent again → the saved one, stock still 3; the same id from another user → 409', async () => {
    const res = await sell(ahmed, s1Body);
    expect(res.status).toBe(200);
    expect(await json<SaleSaved>(res)).toMatchObject({ repeated: true, sale: { number: 1 } });
    expect((await sell(mohamed, s1Body)).status).toBe(409);
    expect(await db.select().from(sales)).toHaveLength(1);
    expect((await product('Oral-B iO9')).onHand).toBe(3);
  });

  it('close 5 Dec: 500 + 2,200 = 2,700 expected, 2,700 counted → difference 0, hand over 2,200, leave 500; twice → 409; no "يقفل اليوم" → 403', async () => {
    const before = await preview(ahmed, TODAY);
    expect(before.numbers).toEqual({ day: TODAY, openingFloat: null, cashSales: EGP(2_200), saleCount: 1, cashRefunds: 0, cashOut: 0, expected: null });
    expect(before).toMatchObject({ close: null, blocked: null, latestClosedDay: null });

    const res = await call(ahmed, '/api/daily-close', 'POST', { day: TODAY, openingFloat: EGP(500), counted: EGP(2_700), floatLeft: EGP(500) });
    expect(res.status).toBe(201);
    const { close } = await json<{ close: DailyCloseView }>(res);
    expect(close).toMatchObject({
      day: TODAY,
      openingFloat: EGP(500),
      cashSales: EGP(2_200),
      cashRefunds: 0,
      cashOut: 0,
      expected: EGP(2_700),
      counted: EGP(2_700),
      difference: 0,
      reason: null,
      floatLeft: EGP(500),
      handOver: EGP(2_200),
      closedByName: 'أحمد محمد',
    });

    const twice = await call(mohamed, '/api/daily-close', 'POST', { day: TODAY, counted: EGP(2_700), floatLeft: EGP(500) });
    expect(twice.status).toBe(409);
    expect(await json<{ close: DailyCloseView }>(twice)).toMatchObject({ close: { id: close.id, closedByName: 'أحمد محمد' } });
    expect((await preview(owner, TODAY)).close).toMatchObject({ id: close.id });

    await db.update(users).set({ canDailyClose: false }).where(eq(users.username, 'mohamed'));
    expect((await call(mohamed, `/api/daily-close?day=${TODAY}`)).status).toBe(403);
    expect((await call(mohamed, '/api/daily-close', 'POST', { day: TODAY, counted: 0, floatLeft: 0 })).status).toBe(403);
  });
});

describe('never blocked, flags, races and the drawer (fresh tables)', () => {
  beforeAll(async () => {
    await setup();
    // Today: iO9 5 × 950, Ugreen 1 × 120 (one piece left), paid from outside the drawer. Braun: never bought.
    await buy([
      { productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) },
      { productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(120) },
    ]);
  });

  it('below the selling price: saved and flagged, the price stays', async () => {
    const res = await sell(ahmed, saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_000) }], EGP(1_000)));
    expect(res.status).toBe(201);
    const { sale } = await json<SaleSaved>(res);
    expect(sale.lines[0]).toMatchObject({ listPrice: EGP(1_200), belowListPrice: true, stockWentNegative: false, onHand: 4 });
    expect(await product('Oral-B iO9')).toMatchObject({ onHand: 4, defaultPrice: EGP(1_200) });
  });

  it('past stock (never bought): saved, stock −1, flagged, cost snapshot 0', async () => {
    const res = await sell(ahmed, saleBody([{ productId: id['Braun Thermoscan 7']!, qty: 1, unitPrice: EGP(850) }], EGP(1_000)));
    expect(res.status).toBe(201);
    const { sale } = await json<SaleSaved>(res);
    expect(sale.lines[0]).toMatchObject({ listPrice: EGP(850), belowListPrice: false, stockWentNegative: true, onHand: -1 });
    const [line] = await db.select().from(saleLines).where(eq(saleLines.saleId, sale.id));
    expect(line).toMatchObject({ unitCost: 0, onHandBefore: 0 });
    expect((await product('Braun Thermoscan 7')).onHand).toBe(-1);
  });

  it('two sales of the last piece at once: both saved, stock −1, no lost update', async () => {
    const line = { productId: id['Ugreen Tracker']!, qty: 1, unitPrice: EGP(200) };
    const [a, b] = await Promise.all([sell(ahmed, saleBody([line], EGP(200))), sell(mohamed, saleBody([line], EGP(200)))]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect((await product('Ugreen Tracker')).onHand).toBe(-1);
    const lines = await db.select().from(saleLines).where(eq(saleLines.productId, id['Ugreen Tracker']!));
    expect(lines.map((l) => [l.onHandBefore, l.stockWentNegative]).sort()).toEqual([[0, true], [1, false]]);
    const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.productId, id['Ugreen Tracker']!), eq(stockMovements.type, 'sale')));
    expect(moves.reduce((n, m) => n + m.qtyDelta, 0)).toBe(-2);
  });

  it('refused: cash less than the total, the same product twice; price 0 is allowed (flagged)', async () => {
    const short = await sell(ahmed, saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_200) }], EGP(1_000)));
    expect(short.status).toBe(400);
    expect(await json<{ error: string; message: string }>(short)).toMatchObject({ error: 'cash_short' });
    const twice = { productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_200) };
    expect((await sell(ahmed, saleBody([twice, twice], EGP(2_400)))).status).toBe(400);
    expect((await product('Oral-B iO9')).onHand).toBe(4);

    const gift = await sell(owner, saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: 0 }], 0));
    expect(gift.status).toBe(201);
    expect((await json<SaleSaved>(gift)).sale).toMatchObject({ total: 0, lines: [{ belowListPrice: true }] });
  });

  it('sale time: an earlier time counts on its own day; more than 10 minutes ahead → the server’s time', async () => {
    const yesterdayNoon = new Date(`${YESTERDAY}T12:00:00+02:00`).toISOString();
    const old = await sell(ahmed, saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_200) }], EGP(1_200), { createdAt: yesterdayNoon }));
    expect(old.status).toBe(201);
    expect((await json<SaleSaved>(old)).sale.createdAt).toBe(yesterdayNoon);
    expect((await preview(owner, YESTERDAY)).numbers).toMatchObject({ cashSales: EGP(1_200), saleCount: 1 });

    const ahead = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const future = await json<SaleSaved>(await sell(ahmed, saleBody([{ productId: id['Ugreen Tracker']!, qty: 1, unitPrice: EGP(200) }], EGP(200), { createdAt: ahead })));
    expect(Math.abs(new Date(future.sale.createdAt).getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('drawer: drawer purchases today lower the expected cash, a cancelled one too (the cash left the drawer); past-dated ones do not', async () => {
    const before = (await preview(owner, TODAY)).numbers;
    // today's sales: 1,000 + 850 + 200 + 200 + 0 + 200 (the "ahead" one) = 2,450
    expect(before).toMatchObject({ cashSales: EGP(2_450), saleCount: 6, cashOut: 0 });

    expect((await buy([{ productId: id['Ugreen Tracker']!, qty: 2, unitCost: EGP(120) }], { paidFrom: 'drawer' })).status).toBe(201);
    const cancelled = await buy([{ productId: id['Braun Thermoscan 7']!, qty: 1, unitCost: EGP(550) }], { paidFrom: 'drawer' });
    const { purchase } = await json<{ purchase: { id: string } }>(cancelled);
    expect((await call(owner, `/api/purchases/${purchase.id}/cancel`, 'POST')).status).toBe(200);
    // A past date is always paid from outside the drawer, whatever was sent.
    expect((await buy([{ productId: id['Oral-B iO9']!, qty: 1, unitCost: EGP(950) }], { paidFrom: 'drawer', purchasedOn: YESTERDAY })).status).toBe(201);

    // Owner adjustments 2026-12-23 (items 12–13): 240 + the cancelled 550 (before: 240, cancelled ones were left out).
    expect((await preview(owner, TODAY)).numbers).toMatchObject({ cashSales: EGP(2_450), cashOut: EGP(790) });
    expect((await preview(owner, YESTERDAY)).numbers).toMatchObject({ cashOut: 0 });
  });

  it('closing: the oldest unclosed day with cash is offered first; reason required on a difference; an earlier day than the latest close is refused; a later sale leaves the close as it was', async () => {
    // Owner E17: yesterday had a sale and was never closed, so the screen offers it first.
    expect(await oldestOpenDay(db, null, TODAY)).toBe(YESTERDAY);
    expect((await json<DailyClosePreview>(await call(owner, '/api/daily-close'))).day).toBe(YESTERDAY);
    // Skipping it is still allowed. First close today: the opening float is asked for.
    expect((await call(owner, '/api/daily-close', 'POST', { day: TODAY, counted: EGP(2_160), floatLeft: EGP(500) })).status).toBe(400);
    const noReason = await call(owner, '/api/daily-close', 'POST', { day: TODAY, openingFloat: EGP(500), counted: EGP(2_700), floatLeft: EGP(500) });
    expect(noReason.status).toBe(400);
    expect(await json<{ error: string }>(noReason)).toMatchObject({ error: 'reason_required' });
    expect((await call(owner, '/api/daily-close', 'POST', { day: TODAY, openingFloat: EGP(500), counted: EGP(500), floatLeft: EGP(600), reason: 'x' })).status).toBe(400); // float > counted
    expect((await call(owner, '/api/daily-close', 'POST', { day: shiftDay(TODAY, 1), openingFloat: EGP(500), counted: EGP(500), floatLeft: 0 })).status).toBe(400); // future

    // expected = 500 + 2,450 − 790 = 2,160; counted 2,150 → short 10, with a reason.
    const res = await call(owner, '/api/daily-close', 'POST', { day: TODAY, openingFloat: EGP(500), counted: EGP(2_150), floatLeft: EGP(300), reason: 'ادّيت زبون باقي غلط' });
    expect(res.status).toBe(201);
    const { close } = await json<{ close: DailyCloseView }>(res);
    expect(close).toMatchObject({ expected: EGP(2_160), cashOut: EGP(790), difference: EGP(-10), reason: 'ادّيت زبون باقي غلط', handOver: EGP(1_850) });

    const earlier = await call(owner, '/api/daily-close', 'POST', { day: YESTERDAY, openingFloat: EGP(500), counted: EGP(1_700), floatLeft: EGP(500) });
    expect(earlier.status).toBe(409);
    expect(await json<{ error: string }>(earlier)).toMatchObject({ error: 'before_last_close' });
    expect((await preview(owner, YESTERDAY)).blocked).toMatch(/قبل آخر يوم اتقفل/);

    // Decision 10: a sale arriving for a closed day is saved; the close is not changed.
    expect((await sell(ahmed, saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_200) }], EGP(1_200)))).status).toBe(201);
    const after = await preview(owner, TODAY);
    expect(after.close).toMatchObject({ id: close.id, cashSales: EGP(2_450), expected: EGP(2_160) });
    expect(after.numbers.cashSales).toBe(EGP(3_650));

    // Nothing before the latest close is offered any more.
    expect(await oldestOpenDay(db, TODAY, shiftDay(TODAY, 1))).toBeNull();

    // The next day's float comes from this close.
    expect((await call(owner, `/api/daily-close?day=${shiftDay(TODAY, 1)}`)).status).toBe(400); // future day
    expect((await drawerNumbers(db, shiftDay(TODAY, 1))).openingFloat).toBe(EGP(300));
  });

  it('default close day: before 06:00 Cairo → yesterday while it isn’t closed', () => {
    const at = (time: string) => new Date(`2026-12-06T${time}+02:00`);
    expect(defaultCloseDay(null, at('02:00:00'))).toBe('2026-12-05');
    expect(defaultCloseDay('2026-12-04', at('05:59:00'))).toBe('2026-12-05');
    expect(defaultCloseDay('2026-12-05', at('02:00:00'))).toBe('2026-12-06');
    expect(defaultCloseDay(null, at('06:00:00'))).toBe('2026-12-06');
  });
});

describe('block 04b: the owner sends a sale kept on a device under its seller (soldBy)', () => {
  beforeAll(async () => {
    await setup();
    await buy([{ productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) }]);
  });

  it('a deactivated employee’s sale: saved under the employee, once; employees can’t use soldBy; an unknown seller is refused', async () => {
    const [ahmedRow] = await db.select().from(users).where(eq(users.username, 'ahmed'));
    const [mohamedRow] = await db.select().from(users).where(eq(users.username, 'mohamed'));
    // أحمد sold offline an hour ago; then the owner deactivated him before the sale was sent.
    const body = saleBody([{ productId: id['Oral-B iO9']!, qty: 1, unitPrice: EGP(1_200) }], EGP(1_200), { createdAt: new Date(Date.now() - 60 * 60_000).toISOString() });
    expect((await call(owner, `/api/employees/${ahmedRow!.id}`, 'PATCH', { active: false })).status).toBe(200);

    // Employees can't send for someone else (not even for themselves through soldBy).
    expect((await sell(mohamed, { ...body, soldBy: ahmedRow!.id })).status).toBe(403);
    expect((await sell(mohamed, { ...body, soldBy: mohamedRow!.id })).status).toBe(403);
    // Unknown seller.
    const unknown = await sell(owner, { ...body, soldBy: randomUUID() });
    expect(unknown.status).toBe(400);
    expect(await json<{ error: string }>(unknown)).toMatchObject({ error: 'unknown_seller' });
    expect(await db.select().from(sales)).toHaveLength(0);

    const res = await sell(owner, { ...body, soldBy: ahmedRow!.id });
    expect(res.status).toBe(201);
    const saved = await json<SaleSaved>(res);
    expect(saved.sale).toMatchObject({ id: body.id, createdByName: 'أحمد محمد', createdAt: body.createdAt });
    expect(saved.products).toEqual([{ id: id['Oral-B iO9'], onHand: 4 }]);
    const [row] = await db.select().from(sales).where(eq(sales.id, body.id));
    expect(row!.createdBy).toBe(ahmedRow!.id);
    const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.productId, id['Oral-B iO9']!), eq(stockMovements.type, 'sale')));
    expect(moves.map((m) => [m.qtyDelta, m.createdBy])).toEqual([[-1, ahmedRow!.id]]);

    // Sent again (a retry after a timeout): the saved one, not a conflict; without soldBy it is someone else's id.
    const again = await sell(owner, { ...body, soldBy: ahmedRow!.id });
    expect(again.status).toBe(200);
    expect(await json<SaleSaved>(again)).toMatchObject({ repeated: true, sale: { id: body.id } });
    expect((await sell(owner, body)).status).toBe(409);
    expect(await db.select().from(sales)).toHaveLength(1);
    expect((await product('Oral-B iO9')).onHand).toBe(4);
  });
});
