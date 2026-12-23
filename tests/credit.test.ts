// Owner adjustments 2026-12-23 (PROGRESS.md items 6–16), December story (seed):
// - supplier credit: a purchase paid in part → what we still owe النيل; a later payment from the drawer →
//   that day's close; a cancelled purchase's paid money stays as a credit; employees never pay in part, never
//   record payments and never get balances;
// - a new selling price typed on a purchase → a price_history row; the cancel puts the old price back with a
//   new row;
// - sales compare with the selling price in force at the sale time (no minimum price).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { priceHistory, products, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { cairoToday, type PurchaseView, type Supplier, type SupplierDetail, type SupplierPayment } from '../src/shared/purchasing.ts';
import type { DailyClosePreview, SaleView } from '../src/shared/sales.ts';
import { shiftDay } from '../src/shared/sales.ts';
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
let ahmed: string; // employee: sell + daily close
let mohamed: string; // employee: may purchase too, no costs
const id: Record<string, string> = {};
let nile: string;

type Lines = { productId: string; qty: number; unitCost: number; newPrice?: number }[];
const buy = (cookie: string, lines: Lines, extra: Record<string, unknown> = {}) =>
  call(cookie, '/api/purchases', 'POST', { id: randomUUID(), supplierId: nile, paidFrom: 'outside', lines, ...extra });
const pay = (cookie: string, body: Record<string, unknown>, supplierId = nile) => call(cookie, `/api/suppliers/${supplierId}/payments`, 'POST', { id: randomUUID(), ...body });
const nileNow = async () => (await json<{ suppliers: Supplier[] }>(await call(owner, '/api/suppliers'))).suppliers.find((s) => s.id === nile)!;
const detail = async () => json<SupplierDetail>(await call(owner, `/api/suppliers/${nile}`));
const cashOut = async (day: string) => (await json<DailyClosePreview>(await call(owner, `/api/daily-close?day=${day}`))).numbers.cashOut;
const sellRows = (productId: string) =>
  db.select().from(priceHistory).where(and(eq(priceHistory.productId, productId), eq(priceHistory.kind, 'sell'))).orderBy(priceHistory.createdAt);
async function product(name: string) {
  const [row] = await db.select().from(products).where(eq(products.name, name));
  return row!;
}

beforeAll(async () => {
  await clearTables(db);
  await seed(db, PASSWORD);
  await db.update(users).set({ canPurchase: true }).where(eq(users.username, 'mohamed'));
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
  for (const p of await db.select().from(products)) id[p.name] = p.id;
  for (const s of await db.select().from(suppliers)) id[s.name] = s.id;
  nile = id['النيل للإلكترونيات']!;
});

afterAll(async () => {
  await db.$client.end();
});

describe('supplier credit (owner)', () => {
  it('P-0001 5,950 with 2,000 paid now, the rest by a due day → we owe النيل 3,950', async () => {
    const res = await buy(owner, [{ productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) }, { productId: id['Ugreen Tracker']!, qty: 10, unitCost: EGP(120) }], {
      paidNow: EGP(2_000),
      dueOn: shiftDay(TODAY, 7),
    });
    expect(res.status).toBe(201);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(purchase).toMatchObject({ total: EGP(5_950), paidNow: EGP(2_000), dueOn: shiftDay(TODAY, 7) });

    expect(await nileNow()).toMatchObject({ balance: EGP(3_950), overdue: false });
    const d = await detail();
    expect(d.supplier.balance).toBe(EGP(3_950));
    expect(d.purchases[0]).toMatchObject({ total: EGP(5_950), paidNow: EGP(2_000), dueOn: shiftDay(TODAY, 7) });
    expect(d.payments).toEqual([]);
  });

  it('refuses: more than the total, a due day when all is paid or before the purchase day, a rest with "مش فاكر"', async () => {
    const line = [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(120) }];
    expect((await buy(owner, line, { paidNow: EGP(121) })).status).toBe(400);
    expect((await buy(owner, line, { paidNow: -1 })).status).toBe(400);
    expect((await buy(owner, line, { dueOn: shiftDay(TODAY, 3) })).status).toBe(400); // fully paid
    expect((await buy(owner, line, { paidNow: 0, dueOn: shiftDay(TODAY, -1) })).status).toBe(400);
    expect((await buy(owner, line, { supplierId: null, purchasedOn: shiftDay(TODAY, -2), paidNow: 0 })).status).toBe(400);
    expect((await nileNow()).balance).toBe(EGP(3_950));
  });

  it('a past rest whose due day passed marks the supplier overdue', async () => {
    const res = await buy(owner, [{ productId: id['Braun Thermoscan 7']!, qty: 1, unitCost: EGP(550) }], {
      purchasedOn: shiftDay(TODAY, -10),
      paidNow: EGP(300),
      dueOn: shiftDay(TODAY, -3),
    });
    expect(res.status).toBe(201);
    expect(await nileNow()).toMatchObject({ balance: EGP(4_200), overdue: true });
  });

  it('a later payment from the drawer lowers what we owe and counts in that day’s close; from outside or past-dated it doesn’t', async () => {
    const before = await cashOut(TODAY); // P-0001 was paid from outside
    expect(before).toBe(0);
    const res = await pay(owner, { amount: EGP(1_000), paidFrom: 'drawer', note: 'جزء من الباقي' });
    expect(res.status).toBe(201);
    const { payment, supplier } = await json<{ payment: SupplierPayment; supplier: Supplier }>(res);
    expect(payment).toMatchObject({ amount: EGP(1_000), paidOn: TODAY, paidFrom: 'drawer', note: 'جزء من الباقي', createdByName: 'صاحب المحل' });
    expect(supplier.balance).toBe(EGP(3_200));

    expect((await pay(owner, { amount: EGP(250), paidFrom: 'outside' })).status).toBe(201);
    const old = await pay(owner, { amount: EGP(250), paidFrom: 'drawer', paidOn: shiftDay(TODAY, -1) });
    expect(((await json<{ payment: SupplierPayment }>(old)).payment)).toMatchObject({ paidFrom: 'outside' });

    expect(await cashOut(TODAY)).toBe(EGP(1_000));
    expect(await cashOut(shiftDay(TODAY, -1))).toBe(0);
    expect((await nileNow()).balance).toBe(EGP(2_700));
    expect((await detail()).payments).toHaveLength(3);
  });

  it('a payment sent twice is saved once; a bad amount or a future day is refused', async () => {
    const body = { id: randomUUID(), amount: EGP(100), paidFrom: 'outside' };
    const [a, b] = await Promise.all([call(owner, `/api/suppliers/${nile}/payments`, 'POST', body), call(owner, `/api/suppliers/${nile}/payments`, 'POST', body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect((await pay(owner, { amount: 0, paidFrom: 'outside' })).status).toBe(400);
    expect((await pay(owner, { amount: EGP(10), paidFrom: 'outside', paidOn: shiftDay(TODAY, 1) })).status).toBe(400);
    expect((await pay(owner, { amount: EGP(10) })).status).toBe(400); // today: from where?
    expect((await nileNow()).balance).toBe(EGP(2_600));
  });

  it('cancelling a partly paid purchase: the rest is no longer owed, the paid money stays as a credit', async () => {
    const res = await buy(owner, [{ productId: id['Ugreen Tracker']!, qty: 5, unitCost: EGP(130) }], { paidNow: EGP(400), paidFrom: 'drawer' });
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect((await nileNow()).balance).toBe(EGP(2_850)); // + 650 − 400
    expect(await cashOut(TODAY)).toBe(EGP(1_400)); // the 400 left the drawer

    expect((await call(owner, `/api/purchases/${purchase.id}/cancel`, 'POST')).status).toBe(200);
    expect((await nileNow()).balance).toBe(EGP(2_200)); // 2,850 − 650: the 400 paid is still counted as paid
    expect(await cashOut(TODAY)).toBe(EGP(1_400)); // and it still left the drawer
  });
});

describe('employees and supplier money', () => {
  it('an employee’s purchase is always paid in full; a part paid or a payment is refused', async () => {
    const line = [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(120) }];
    expect((await buy(mohamed, line, { paidNow: EGP(50) })).status).toBe(403);
    expect((await buy(mohamed, line, { paidNow: EGP(120), dueOn: shiftDay(TODAY, 2) })).status).toBe(400);
    const full = await buy(mohamed, line);
    expect(full.status).toBe(201);
    expect((await json<{ purchase: PurchaseView }>(full)).purchase).not.toHaveProperty('paidNow');

    expect((await pay(mohamed, { amount: EGP(100), paidFrom: 'outside' })).status).toBe(403);
    expect((await pay(ahmed, { amount: EGP(100), paidFrom: 'outside' })).status).toBe(403);
    expect((await nileNow()).balance).toBe(EGP(2_200)); // the full purchase: + 120 − 120
  });

  it('employees get no balances, due days or payments', async () => {
    const list = await json<{ suppliers: Record<string, unknown>[] }>(await call(mohamed, '/api/suppliers'));
    expect(list.suppliers.length).toBeGreaterThan(0);
    for (const s of list.suppliers) {
      expect(s).not.toHaveProperty('balance');
      expect(s).not.toHaveProperty('overdue');
    }
    expect((await call(mohamed, `/api/suppliers/${nile}`)).status).toBe(403);
    expect((await call(ahmed, '/api/suppliers')).status).toBe(403);
  });
});

describe('a new selling price from a purchase (owner)', () => {
  it('iO9 bought at 1,000 with a new selling price 1,300 → product price and a history row; the cancel restores 1,200 with a new row', async () => {
    const io9 = id['Oral-B iO9']!;
    expect((await buy(mohamed, [{ productId: io9, qty: 1, unitCost: EGP(1_000), newPrice: EGP(1_300) }])).status).toBe(403);

    const res = await buy(owner, [{ productId: io9, qty: 2, unitCost: EGP(1_000), newPrice: EGP(1_300) }]);
    expect(res.status).toBe(201);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(purchase.lines[0]).toMatchObject({ sellPriceBefore: EGP(1_200), defaultPrice: EGP(1_300) });
    expect((await product('Oral-B iO9')).defaultPrice).toBe(EGP(1_300));

    let rows = await sellRows(io9);
    expect(rows.map((r) => [r.price, r.source, r.minPrice])).toEqual([
      [EGP(1_200), 'opening', null], // no minimum price is written any more
      [EGP(1_300), 'purchase', null],
    ]);
    expect(rows[1]).toMatchObject({ sourceId: purchase.lines[0]!.id, reason: `التكلفة اتغيرت في الشراء P-${String(purchase.number).padStart(4, '0')}` });

    // The same price as now: nothing changes.
    const same = await buy(owner, [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(140), newPrice: EGP(200) }]);
    expect((await json<{ purchase: PurchaseView }>(same)).purchase.lines[0]).toMatchObject({ sellPriceBefore: null });
    expect(await sellRows(id['Ugreen Tracker']!)).toHaveLength(1);

    expect((await call(owner, `/api/purchases/${purchase.id}/cancel`, 'POST')).status).toBe(200);
    expect((await product('Oral-B iO9')).defaultPrice).toBe(EGP(1_200));
    rows = await sellRows(io9);
    expect(rows.map((r) => [r.price, r.source])).toEqual([
      [EGP(1_200), 'opening'],
      [EGP(1_300), 'purchase'],
      [EGP(1_200), 'manual'],
    ]);
    expect(rows[2]!.reason).toBe(`إلغاء شراء P-${String(purchase.number).padStart(4, '0')}`);
  });
});

describe('sales and the selling price in force', () => {
  const sell = (lines: { productId: string; qty: number; unitPrice: number }[], createdAt = new Date()) =>
    call(ahmed, '/api/sales', 'POST', {
      id: randomUUID(),
      createdAt: createdAt.toISOString(),
      cashReceived: lines.reduce((t, l) => t + l.qty * l.unitPrice, 0),
      lines: lines.map((l) => ({ id: randomUUID(), ...l })),
    });

  it('below the selling price → flagged; at it → not; a minimum price sent is ignored', async () => {
    const below = await json<{ sale: SaleView }>(await sell([{ productId: id['Braun Thermoscan 7']!, qty: 1, unitPrice: EGP(800) }]));
    expect(below.sale.lines[0]).toMatchObject({ listPrice: EGP(850), belowListPrice: true });
    const res = await call(ahmed, '/api/sales', 'POST', {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      cashReceived: EGP(850),
      lines: [{ id: randomUUID(), productId: id['Braun Thermoscan 7']!, qty: 1, unitPrice: EGP(850), minPrice: EGP(900) }],
    });
    expect((await json<{ sale: SaleView }>(res)).sale.lines[0]).toMatchObject({ listPrice: EGP(850), belowListPrice: false });
  });

  it('a sale made before a price change (sent later) compares with the old price', async () => {
    const madeAt = new Date(Date.now() - 10 * 60_000);
    expect((await call(owner, `/api/products/${id['Braun Thermoscan 7']}/price`, 'POST', { defaultPrice: EGP(900), reason: 'السوق اتغير' })).status).toBe(200);

    const late = await json<{ sale: SaleView }>(await sell([{ productId: id['Braun Thermoscan 7']!, qty: 1, unitPrice: EGP(860) }], madeAt));
    expect(late.sale.lines[0]).toMatchObject({ listPrice: EGP(850), belowListPrice: false });
    const now = await json<{ sale: SaleView }>(await sell([{ productId: id['Braun Thermoscan 7']!, qty: 1, unitPrice: EGP(860) }]));
    expect(now.sale.lines[0]).toMatchObject({ listPrice: EGP(900), belowListPrice: true });
  });
});
