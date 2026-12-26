// Block 05 returns "done when" (December story, BUILD_PLAN.md §4): S-0001 by أحمد, iO9 2 × 1,100 (5 Dec) →
// R-0001 on 8 Dec: 1 iO9, resellable, refund 1,100 cash from the drawer → iO9 stock 4, cost reversed 950 (average
// cost stays 950), the refund counts in the return day's close (not the sale's, decision 8): drawer 500 → −600,
// allowed (decision 6). Never more back than was sold, also across returns and two returns at once; a damaged piece
// gives no stock back and its cost is a loss (decision 5); a closed day takes "outside" only (decision 7); the same
// return sent twice is saved once; employees may return anyone's sale but never see costs (decision 11);
// without "يسجّل مرتجع" → 403.
//
// Dates are relative to the day the tests run: "8 Dec" = today, "5 Dec" = 3 days ago.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { products, returnLines, returns, stockMovements, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { drawerNumbers, oldestOpenDay } from '../src/server/daily-close.ts';
import { cairoToday, type ProductMovement } from '../src/shared/purchasing.ts';
import { shiftDay, type DailyCloseView, type SaleSaved } from '../src/shared/sales.ts';
import type { RecentSale, ReturnableSale, ReturnSaved } from '../src/shared/returns.ts';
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
const SALE_DAY = shiftDay(TODAY, -3);

let owner: string;
let ahmed: string; // employee: sell + daily close + return (set below), no costs
let mohamed: string; // employee: sell + daily close, no return
const id: Record<string, string> = {};

async function setup() {
  await clearTables(db);
  await seed(db, PASSWORD);
  await db.update(users).set({ canReturn: true }).where(eq(users.username, 'ahmed'));
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
  for (const p of await db.select().from(products)) id[p.name] = p.id;
  // P-0003 (block 03's story): iO9 5 × 950, paid from outside the drawer.
  const bought = await call(owner, '/api/purchases', 'POST', {
    id: randomUUID(),
    supplierId: (await db.select().from(suppliers).limit(1))[0]!.id,
    paidFrom: 'outside',
    lines: [{ productId: id['Oral-B iO9'], qty: 5, unitCost: EGP(950) }],
  });
  expect(bought.status).toBe(201);
}

async function product(name: string) {
  const [row] = await db.select().from(products).where(eq(products.name, name));
  return row!;
}

async function sell(cookie: string, productName: string, qty: number, unitPrice: number, createdAt = new Date().toISOString()) {
  const body = { id: randomUUID(), createdAt, cashReceived: qty * unitPrice, lines: [{ id: randomUUID(), productId: id[productName], qty, unitPrice }] };
  const res = await call(cookie, '/api/sales', 'POST', body);
  expect(res.status).toBe(201);
  return (await json<SaleSaved>(res)).sale;
}

type ReturnLine = { saleLineId: string; qty: number; resellable: boolean };
const returnBody = (saleId: string, lines: ReturnLine[], refundFrom: 'drawer' | 'outside', extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  saleId,
  lines,
  reason: 'الزبون رجّعها',
  refundFrom,
  ...extra,
});
const sendReturn = (cookie: string, body: unknown) => call(cookie, '/api/returns', 'POST', body);
const findSale = async (cookie: string, number: string) => json<{ sale: ReturnableSale }>(await call(cookie, `/api/returns/sale?number=${encodeURIComponent(number)}`));

afterAll(async () => {
  await db.$client.end();
});

describe('December story: R-0001 from S-0001', () => {
  let saleId: string;
  let saleLineId: string;

  beforeAll(async () => {
    await setup();
    const s1 = await sell(ahmed, 'Oral-B iO9', 2, EGP(1_100), `${SALE_DAY}T12:40:00+02:00`);
    saleId = s1.id;
    saleLineId = s1.lines[0]!.id;
    // 5 Dec close: 500 + 2,200 = 2,700, leave 500.
    const closed = await call(ahmed, '/api/daily-close', 'POST', { day: SALE_DAY, openingFloat: EGP(500), counted: EGP(2_700), floatLeft: EGP(500) });
    expect(closed.status).toBe(201);
  });

  it('finds S-0001 by the receipt code (any employee with the permission), costs hidden; the drawer holds 500', async () => {
    const forAhmed = await findSale(ahmed, 'S-0001');
    expect(forAhmed.sale).toMatchObject({ id: saleId, number: 1, total: EGP(2_200), createdByName: 'أحمد محمد', drawer: { day: TODAY, closed: false, cash: EGP(500) } });
    expect(forAhmed.sale.lines).toEqual([
      { saleLineId, productId: id['Oral-B iO9'], productName: 'Oral-B iO9', category: expect.anything(), qty: 2, returned: 0, returnable: 2, unitPrice: EGP(1_100), onHand: 3 },
    ]);
    expect(JSON.stringify(forAhmed)).not.toMatch(/cost|profit/i);
    expect((await findSale(owner, '1')).sale.lines[0]!.unitCost).toBe(EGP(950));
    expect((await call(owner, '/api/returns/sale?number=S-0099')).status).toBe(404);

    const recent = await json<{ sales: RecentSale[] }>(await call(ahmed, `/api/returns/recent?product=${id['Oral-B iO9']}`));
    expect(recent.sales).toEqual([{ id: saleId, number: 1, createdAt: expect.any(String), createdByName: 'أحمد محمد', qty: 2, unitPrice: EGP(1_100), returnable: 2 }]);
  });

  it('R-0001: 1 iO9 resellable, refund 1,100 from the drawer → stock 4, cost back 950, drawer 500 → −600 (sent twice at once: saved once)', async () => {
    const body = returnBody(saleId, [{ saleLineId, qty: 1, resellable: true }], 'drawer');
    const [a, b] = await Promise.all([sendReturn(owner, body), sendReturn(owner, body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const saved = await json<ReturnSaved>(a.status === 201 ? a : b);
    expect(saved.return).toMatchObject({ id: body.id, number: 1, saleId, saleNumber: 1, total: EGP(1_100), refundFrom: 'drawer', reason: 'الزبون رجّعها', damagedCost: 0 });
    expect(saved.return.lines).toEqual([
      { id: expect.any(String), saleLineId, productId: id['Oral-B iO9'], productName: 'Oral-B iO9', qty: 1, resellable: true, refund: EGP(1_100), onHand: 4, unitCost: EGP(950) },
    ]);
    expect(await db.select().from(returns)).toHaveLength(1);

    const io9 = await product('Oral-B iO9');
    expect(io9).toMatchObject({ onHand: 4, avgCost: EGP(950), defaultPrice: EGP(1_200) });
    const [line] = await db.select().from(returnLines);
    expect(line).toMatchObject({ qty: 1, resellable: true, refund: EGP(1_100), unitCost: EGP(950) });
    const moves = await db.select().from(stockMovements).where(and(eq(stockMovements.productId, io9.id), eq(stockMovements.type, 'return')));
    expect(moves.map((m) => [m.qtyDelta, m.unitCost, m.sourceId])).toEqual([[1, EGP(950), line!.id]]);

    // The refund counts on the return's day (today), not the sale's (decision 8).
    const today = await drawerNumbers(db, TODAY);
    expect(today).toEqual({ day: TODAY, openingFloat: EGP(500), cashSales: 0, saleCount: 0, cashRefunds: EGP(1_100), cashOut: 0, expected: EGP(-600) });
    expect((await drawerNumbers(db, SALE_DAY)).cashRefunds).toBe(0);
    expect(await oldestOpenDay(db, SALE_DAY, shiftDay(TODAY, 1))).toBe(TODAY);
    expect((await findSale(owner, 'S-0001')).sale.drawer).toEqual({ day: TODAY, closed: false, cash: EGP(-600) });

    // The product page lists it as a return with its R-number.
    const detail = await json<{ movements: ProductMovement[] }>(await call(owner, `/api/products/${io9.id}`));
    expect(detail.movements[0]).toMatchObject({ kind: 'return', qty: 1, returnId: body.id, returnNumber: 1, saleNumber: null });
  });

  it('never more back than sold: 2 more → refused; the last piece twice at once → one return; damaged → no stock, cost is a loss; employees get no costs', async () => {
    const tooMany = await sendReturn(ahmed, returnBody(saleId, [{ saleLineId, qty: 2, resellable: true }], 'drawer'));
    expect(tooMany.status).toBe(409);
    expect(await json<{ error: string; message: string }>(tooMany)).toMatchObject({ error: 'too_many', message: expect.stringContaining('فاضل قطعة واحدة') });

    const [a, b] = await Promise.all([
      sendReturn(ahmed, returnBody(saleId, [{ saleLineId, qty: 1, resellable: false }], 'outside', { reason: 'فيها عيب' })),
      sendReturn(ahmed, returnBody(saleId, [{ saleLineId, qty: 1, resellable: false }], 'outside', { reason: 'فيها عيب' })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const done = await json<ReturnSaved>(a.status === 201 ? a : b);
    expect(done.return).toMatchObject({ number: expect.any(Number), total: EGP(1_100), refundFrom: 'outside' });
    expect(JSON.stringify(done)).not.toMatch(/cost|profit/i);

    const io9 = await product('Oral-B iO9');
    expect(io9).toMatchObject({ onHand: 4, avgCost: EGP(950) }); // damaged: nothing back on the shelf
    expect(await db.select().from(stockMovements).where(eq(stockMovements.type, 'return'))).toHaveLength(1);
    const forOwner = await json<{ return: ReturnSaved['return'] }>(await call(owner, `/api/returns/${done.return.id}`));
    expect(forOwner.return.damagedCost).toBe(EGP(950)); // "بضاعة تالفة": 1 × 950
    // From outside the drawer: today's expected is unchanged.
    expect((await drawerNumbers(db, TODAY)).cashRefunds).toBe(EGP(1_100));

    const all = await findSale(ahmed, 'S-0001');
    expect(all.sale.lines[0]).toMatchObject({ qty: 2, returned: 2, returnable: 0 });
    const more = await sendReturn(owner, returnBody(saleId, [{ saleLineId, qty: 1, resellable: true }], 'outside'));
    expect(more.status).toBe(409);
    expect(await db.select().from(returns)).toHaveLength(2);
  });

  it('refuses a return without a reason or a refund source, and a line from another sale', async () => {
    const s2 = await sell(owner, 'Ugreen Tracker', 1, EGP(200));
    expect((await sendReturn(owner, returnBody(s2.id, [{ saleLineId: s2.lines[0]!.id, qty: 1, resellable: true }], 'drawer', { reason: '  ' }))).status).toBe(400);
    expect((await sendReturn(owner, returnBody(s2.id, [{ saleLineId: s2.lines[0]!.id, qty: 1, resellable: true }], 'drawer', { refundFrom: 'card' }))).status).toBe(400);
    expect((await sendReturn(owner, returnBody(s2.id, [{ saleLineId, qty: 1, resellable: true }], 'drawer'))).status).toBe(400);
    expect(await db.select().from(returns)).toHaveLength(2);
  });
});

describe('a day already closed, another seller’s sale, permissions', () => {
  it('today closed → "drawer" refused, "outside" saved without touching the close; أحمد returns محمد’s sale; no permission → 403', async () => {
    await setup();
    const sale = await sell(mohamed, 'Oral-B iO9', 1, EGP(1_200));
    const closed = await call(owner, '/api/daily-close', 'POST', { day: TODAY, openingFloat: EGP(500), counted: EGP(1_700), floatLeft: EGP(500) });
    expect(closed.status).toBe(201);
    const { close } = await json<{ close: DailyCloseView }>(closed);

    expect((await findSale(ahmed, 'S-0001')).sale.drawer).toMatchObject({ day: TODAY, closed: true });
    const line = [{ saleLineId: sale.lines[0]!.id, qty: 1, resellable: true }];
    const fromDrawer = await sendReturn(ahmed, returnBody(sale.id, line, 'drawer'));
    expect(fromDrawer.status).toBe(409);
    expect(await json<{ error: string }>(fromDrawer)).toMatchObject({ error: 'day_closed' });
    expect(await db.select().from(returns)).toHaveLength(0);

    const outside = await sendReturn(ahmed, returnBody(sale.id, line, 'outside'));
    expect(outside.status).toBe(201);
    expect((await json<ReturnSaved>(outside)).return).toMatchObject({ number: 1, refundFrom: 'outside', total: EGP(1_200), createdByName: 'أحمد محمد' });
    expect((await product('Oral-B iO9')).onHand).toBe(5);
    expect(await drawerNumbers(db, TODAY, close.openingFloat)).toMatchObject({ cashRefunds: 0, expected: close.expected });

    // محمد (no "يسجّل مرتجع") can't find or return a sale, not even his own.
    expect((await call(mohamed, '/api/returns/sale?number=1')).status).toBe(403);
    expect((await sendReturn(mohamed, returnBody(sale.id, line, 'outside'))).status).toBe(403);
    expect(await db.select().from(returns)).toHaveLength(1);
  });
});
