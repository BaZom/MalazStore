// Block 05 part B "done when" (December story, BUILD_PLAN.md §4): stock count C-0001 on 15 Dec, Ugreen 45 counted 44
// → adjustment −1 at the average cost (loss 120), stock 44, average cost unchanged. Only the owner confirms (decision
// 15), a reason is required for a difference, a confirm sent twice writes one set of movements, a cancelled count is
// kept and moves no stock. Selling during a count doesn't change the difference (decision 13); an offline sale made
// before the count but received after it is shown on the line and raised as an alert (decision 14). Alerts (owner
// only) list the story's flagged sale (S-0001, iO9 2 × 1,100 below 1,200) and the count difference; seen ones move
// to the archive. The operations log shows employees their own operations only, without costs.
//
// Dates are relative to the day the tests run: "15 Dec" = today, "5 Dec" = 10 days ago, "30 Nov" = 15 days ago.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { products, stockCounts, stockMovements, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { cairoToday, type HomeSummary, type ProductMovement } from '../src/shared/purchasing.ts';
import { shiftDay, type SaleSaved, type SaleView } from '../src/shared/sales.ts';
import type { CountSaved, CountView } from '../src/shared/stock-counts.ts';
import type { AlertList } from '../src/shared/alerts.ts';
import type { HistoryList } from '../src/shared/history.ts';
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

let owner: string;
let ahmed: string; // employee: sell + daily close + stock count (set below), no costs
let mohamed: string; // employee: sell + daily close, no stock count
const id: Record<string, string> = {};

async function setup() {
  await clearTables(db);
  await seed(db, PASSWORD);
  await db.update(users).set({ canStockCount: true }).where(eq(users.username, 'ahmed'));
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
  for (const p of await db.select().from(products)) id[p.name] = p.id;
  const supplierId = (await db.select().from(suppliers).limit(1))[0]!.id;
  const buy = async (lines: { productId: string; qty: number; unitCost: number }[], extra: Record<string, unknown> = {}) => {
    const res = await call(owner, '/api/purchases', 'POST', { id: randomUUID(), supplierId, paidFrom: 'outside', lines, ...extra });
    expect(res.status).toBe(201);
  };
  // 30 Nov shelf stock and P-0003: Ugreen 35 + 10 = 45 at 120, Braun 2 at 550, iO9 5 at 950.
  await buy([{ productId: id['Ugreen Tracker']!, qty: 35, unitCost: EGP(120) }], { purchasedOn: shiftDay(TODAY, -15) });
  await buy([{ productId: id['Braun Thermoscan 7']!, qty: 2, unitCost: EGP(550) }], { purchasedOn: shiftDay(TODAY, -15) });
  await buy([
    { productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) },
    { productId: id['Ugreen Tracker']!, qty: 10, unitCost: EGP(120) },
  ]);
}

async function product(name: string) {
  const [row] = await db.select().from(products).where(eq(products.name, name));
  return row!;
}

async function sell(cookie: string, productName: string, qty: number, unitPrice: number, createdAt = new Date().toISOString()): Promise<SaleView> {
  const body = { id: randomUUID(), createdAt, cashReceived: qty * unitPrice, lines: [{ id: randomUUID(), productId: id[productName], qty, unitPrice }] };
  const res = await call(cookie, '/api/sales', 'POST', body);
  expect(res.status).toBe(201);
  return (await json<SaleSaved>(res)).sale;
}

/** Enter a counted number (and reason) for a product, or only a reason. */
async function enter(cookie: string, productName: string, actualQty: number | undefined, reason?: string) {
  const res = await call(cookie, '/api/stock-counts/open/lines', 'PUT', { productId: id[productName], actualQty, reason });
  expect(res.status).toBe(200);
  return (await json<{ count: CountView }>(res)).count;
}

const openCount = async (cookie: string) => (await json<{ count: CountView | null }>(await call(cookie, '/api/stock-counts/open'))).count;
const confirm = (cookie: string, count: CountView, version = count.version) => call(cookie, `/api/stock-counts/${count.id}/confirm`, 'POST', { version });
const adjustments = () => db.select().from(stockMovements).where(eq(stockMovements.type, 'adjustment'));
const alerts = async (query = '') => json<AlertList>(await call(owner, `/api/alerts${query}`));

afterAll(async () => {
  await db.$client.end();
});

describe('December story: C-0001, Ugreen 45 → 44', () => {
  let s1: SaleView;
  let count: CountView;

  beforeAll(async () => {
    await setup();
    s1 = await sell(ahmed, 'Oral-B iO9', 2, EGP(1_100), `${shiftDay(TODAY, -10)}T12:40:00+02:00`); // S-0001, flagged below 1,200
  });

  it('أحمد counts (sees the system number, no costs); the first entry opens C-0001; nothing moves yet', async () => {
    expect(await openCount(ahmed)).toBeNull();
    await enter(ahmed, 'Ugreen Tracker', 44);
    await enter(ahmed, 'Oral-B iO9', 3);
    count = await enter(ahmed, 'Braun Thermoscan 7', 2);
    expect(count).toMatchObject({ number: 1, status: 'draft', createdByName: 'أحمد محمد' });
    const ugreen = count.lines.find((l) => l.productName === 'Ugreen Tracker')!;
    expect(ugreen).toMatchObject({ recordedQty: 45, actualQty: 44, difference: -1, onHand: 45, enteredByName: 'أحمد محمد', lateSales: [] });
    expect(count.lines.filter((l) => l.difference === 0)).toHaveLength(2);
    expect(JSON.stringify(count)).not.toMatch(/cost/i);
    // The owner sees the value at cost.
    const forOwner = (await openCount(owner))!;
    expect(forOwner.lines.find((l) => l.productName === 'Ugreen Tracker')).toMatchObject({ unitCost: EGP(120), costValue: EGP(-120) });
    expect(forOwner.costValue).toBe(EGP(-120));
    expect((await product('Ugreen Tracker')).onHand).toBe(45);
    expect(await adjustments()).toHaveLength(0);
  });

  it('only the owner confirms; a difference needs a reason; no count permission → 403', async () => {
    expect((await confirm(ahmed, count)).status).toBe(403);
    expect((await call(mohamed, '/api/stock-counts/open')).status).toBe(403);
    expect((await call(mohamed, '/api/stock-counts/open/lines', 'PUT', { productId: id['Ugreen Tracker'], actualQty: 1 })).status).toBe(403);

    const noReason = await confirm(owner, count);
    expect(noReason.status).toBe(400);
    expect(await json<{ error: string; message: string }>(noReason)).toMatchObject({ error: 'reason_required', message: expect.stringContaining('Ugreen Tracker') });
    expect(await adjustments()).toHaveLength(0);

    // Picking the reason later keeps the counted number and its system number.
    count = await enter(ahmed, 'Ugreen Tracker', undefined, 'قطعة مفقودة');
    expect(count.lines.find((l) => l.productName === 'Ugreen Tracker')).toMatchObject({ recordedQty: 45, actualQty: 44, reason: 'قطعة مفقودة' });
    // A version the owner didn't review is refused.
    expect((await confirm(owner, count, count.version - 1)).status).toBe(409);
  });

  it('owner confirms (twice at once: saved once) → adjustment −1 at 120, Ugreen 44, average cost unchanged, loss 120', async () => {
    const [a, b] = await Promise.all([confirm(owner, count), confirm(owner, count)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    const saved = await json<CountSaved>(a.status === 201 ? a : b);
    expect(saved.count).toMatchObject({ number: 1, status: 'confirmed', confirmedByName: expect.any(String), costValue: EGP(-120) });

    const moves = await adjustments();
    expect(moves.map((m) => [m.productId, m.qtyDelta, m.unitCost])).toEqual([[id['Ugreen Tracker'], -1, EGP(120)]]);
    expect(await product('Ugreen Tracker')).toMatchObject({ onHand: 44, avgCost: EGP(120) });
    expect(await product('Oral-B iO9')).toMatchObject({ onHand: 3, avgCost: EGP(950) });
    expect(await product('Braun Thermoscan 7')).toMatchObject({ onHand: 2, avgCost: EGP(550) });
    expect(await openCount(owner)).toBeNull();

    // The product page shows it as "تعديل جرد C-0001".
    const detail = await json<{ movements: ProductMovement[] }>(await call(owner, `/api/products/${id['Ugreen Tracker']}`));
    expect(detail.movements[0]).toMatchObject({ kind: 'adjustment', qty: -1, countId: count.id, countNumber: 1 });
    // A confirmed count can't be cancelled.
    expect((await call(owner, `/api/stock-counts/${count.id}/cancel`, 'POST')).status).toBe(409);
  });

  it('alerts (owner only) list S-0001 below the price and the count difference; seen → archive; "شفت الكل"', async () => {
    expect((await call(ahmed, '/api/alerts')).status).toBe(403);
    // A returned flagged sale keeps its alert.
    await db.update(users).set({ canReturn: true }).where(eq(users.username, 'ahmed'));
    const returned = await call(ahmed, '/api/returns', 'POST', { id: randomUUID(), saleId: s1.id, lines: [{ saleLineId: s1.lines[0]!.id, qty: 1, resellable: true }], reason: 'الزبون رجّعها', refundFrom: 'outside' });
    expect(returned.status).toBe(201);

    const list = await alerts();
    expect(list.unseen).toBe(2);
    expect(list.alerts).toHaveLength(2);
    const below = list.alerts.find((a) => a.kind === 'below_price')!;
    expect(below).toMatchObject({ sourceId: s1.lines[0]!.id, saleId: s1.id, saleNumber: 1, productName: 'Oral-B iO9', byName: 'أحمد محمد', qty: 2, unitPrice: EGP(1_100), listPrice: EGP(1_200), amount: EGP(200), seenAt: null });
    const diff = list.alerts.find((a) => a.kind === 'count_difference')!;
    expect(diff).toMatchObject({ productName: 'Ugreen Tracker', countId: count.id, countNumber: 1, recorded: 45, actual: 44, qty: -1, amount: EGP(-120), reason: 'قطعة مفقودة', byName: 'أحمد محمد' });
    expect(list.alerts[0]!.kind).toBe('count_difference'); // newest first
    expect((await alerts('?kind=below_price')).alerts).toHaveLength(1);

    const home = await json<HomeSummary>(await call(owner, '/api/home'));
    expect(home.attention.alerts.unseen).toBe(2);
    expect(home.operations[0]).toMatchObject({ kind: 'return', number: 1, saleNumber: 1, names: ['Oral-B iO9'], pieces: 1, total: EGP(1_100) });

    expect((await call(owner, '/api/alerts/seen', 'POST', { items: [{ kind: 'below_price', sourceId: below.sourceId }] })).status).toBe(200);
    const after = await alerts();
    expect(after).toMatchObject({ unseen: 1, seen: 1 });
    expect(after.alerts.map((a) => a.kind)).toEqual(['count_difference']);
    const archive = await alerts('?tab=seen');
    expect(archive.alerts).toEqual([expect.objectContaining({ kind: 'below_price', seenAt: expect.any(String) })]);

    // "شفت الكل": everything the page shows; sent twice is harmless.
    const all = { items: after.alerts.map((a) => ({ kind: a.kind, sourceId: a.sourceId })) };
    expect((await call(owner, '/api/alerts/seen', 'POST', all)).status).toBe(200);
    expect((await call(owner, '/api/alerts/seen', 'POST', all)).status).toBe(200);
    expect(await alerts()).toMatchObject({ unseen: 0, seen: 2, alerts: [] });
    expect((await call(ahmed, '/api/alerts/seen', 'POST', all)).status).toBe(403);
  });

  it('operations log: the owner sees everything (C-0001 with its loss at cost); أحمد sees only his own, without costs', async () => {
    const forOwner = await json<HistoryList>(await call(owner, '/api/history'));
    expect(forOwner.counts).toEqual({ all: 6, sale: 1, purchase: 3, return: 1, count: 1 });
    const c1 = forOwner.rows.find((r) => r.kind === 'count')!;
    expect(c1).toMatchObject({ number: 1, pieces: -1, costValue: EGP(-120), lines: [{ name: 'Ugreen Tracker', qty: -1, reason: 'قطعة مفقودة' }] });
    expect((await json<HistoryList>(await call(owner, '/api/history?q=C-0001'))).rows.map((r) => r.number)).toEqual([1]);
    expect((await json<HistoryList>(await call(owner, '/api/history?q=ugreen&kind=purchase'))).total).toBe(2);

    const forAhmed = await json<HistoryList>(await call(ahmed, '/api/history'));
    expect(forAhmed.rows.map((r) => `${r.kind}-${r.number}`).sort()).toEqual(['return-1', 'sale-1']);
    expect(forAhmed.people).toEqual([]);
    expect(JSON.stringify(forAhmed)).not.toMatch(/cost/i);
  });
});

describe('selling during a count, a late offline sale, cancelling', () => {
  it('a sale after the entry leaves the difference as counted; an earlier sale received later is warned and alerted', async () => {
    await setup();
    const before = new Date(Date.now() - 60 * 60 * 1000).toISOString(); // sold offline an hour ago
    let count = await enter(ahmed, 'Ugreen Tracker', 44, 'قطعة مفقودة'); // system 45
    await sell(mohamed, 'Ugreen Tracker', 1, EGP(200)); // sold after it was counted
    const late = await sell(mohamed, 'Oral-B iO9', 1, EGP(1_200), before);
    count = await enter(ahmed, 'Oral-B iO9', 5, 'غلطة في التسجيل'); // system 4 (the late sale arrived before it was counted): +1

    count = (await openCount(owner))!;
    const ugreen = count.lines.find((l) => l.productName === 'Ugreen Tracker')!;
    expect(ugreen).toMatchObject({ recordedQty: 45, actualQty: 44, difference: -1, onHand: 44, lateSales: [] });
    // iO9 was counted after the late sale arrived: no warning on it.
    expect(count.lines.find((l) => l.productName === 'Oral-B iO9')!.lateSales).toEqual([]);

    // Braun counted, then an offline sale from before the count arrives → warned on the line + an alert.
    count = await enter(ahmed, 'Braun Thermoscan 7', 2);
    const offline = await sell(mohamed, 'Braun Thermoscan 7', 1, EGP(850), before);
    count = (await openCount(owner))!;
    expect(count.lines.find((l) => l.productName === 'Braun Thermoscan 7')!.lateSales).toEqual([
      { saleId: offline.id, saleNumber: offline.number, qty: 1, soldAt: expect.any(String), receivedAt: expect.any(String) },
    ]);
    expect((await alerts('?kind=late_after_count')).alerts).toEqual([expect.objectContaining({ sourceId: offline.lines[0]!.id, productName: 'Braun Thermoscan 7', countNumber: 1 })]);
    expect(late.number).toBeLessThan(offline.number);

    const done = await confirm(owner, count);
    expect(done.status).toBe(201);
    expect(await product('Ugreen Tracker')).toMatchObject({ onHand: 43, avgCost: EGP(120) }); // 45 − 1 sold − 1 missing
    expect((await product('Oral-B iO9')).onHand).toBe(5); // 4 + 1 found
    expect((await product('Braun Thermoscan 7')).onHand).toBe(1); // no difference written; the late sale took 1
  });

  it('cancel: kept with its lines, no stock moves, the next count gets its own number; employees can’t cancel', async () => {
    await setup();
    const count = await enter(ahmed, 'Ugreen Tracker', 40, 'قطعة مفقودة');
    expect((await call(ahmed, `/api/stock-counts/${count.id}/cancel`, 'POST')).status).toBe(403);
    const cancelled = await call(owner, `/api/stock-counts/${count.id}/cancel`, 'POST');
    expect(cancelled.status).toBe(200);
    expect((await json<CountSaved>(cancelled)).count).toMatchObject({ status: 'cancelled', lines: [expect.objectContaining({ actualQty: 40 })] });
    expect((await call(owner, `/api/stock-counts/${count.id}/cancel`, 'POST')).status).toBe(200); // again: harmless
    expect((await confirm(owner, count)).status).toBe(409);
    expect(await adjustments()).toHaveLength(0);
    expect((await product('Ugreen Tracker')).onHand).toBe(45);
    expect(await db.select().from(stockCounts)).toHaveLength(1);

    const next = await enter(ahmed, 'Ugreen Tracker', 45);
    expect(next).toMatchObject({ number: 2, status: 'draft' });
    expect((await call(owner, '/api/history?kind=count')).ok).toBe(true);
    expect((await json<HistoryList>(await call(owner, '/api/history?kind=count'))).total).toBe(0); // only confirmed counts are listed
  });
});
