// Block 03 "done when" (December story, BUILD_PLAN.md §4): opening 1 Dec = 37 pieces, 5,300 at cost;
// P-0001 3 Dec = 5,950, stock iO9 5 / Ugreen 45, iO9 avg cost 950, price_history iO9 850 → 950 and none
// for Ugreen; weighted average (negative stock counts as 0); a purchase sent twice saves once; cancel puts
// everything back exactly; employees never get costs; opening and supplier management are the owner's.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { priceHistory, products, purchases, stockMovements, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { weightedAverage } from '../src/shared/stock.ts';
import type { HomeSummary, PurchaseView, SupplierDetail } from '../src/shared/purchasing.ts';
import type { Product } from '../src/shared/products.ts';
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

let owner: string;
let ahmed: string; // employee: no purchase permission
let mohamed: string; // employee: may purchase, may not see costs
const id: Record<string, string> = {};

async function product(name: string) {
  const [row] = await db.select().from(products).where(eq(products.name, name));
  return row!;
}

const costRows = (productId: string) =>
  db.select().from(priceHistory).where(and(eq(priceHistory.productId, productId), eq(priceHistory.kind, 'cost'))).orderBy(priceHistory.createdAt);

function buy(cookie: string, supplierId: string, lines: { productId: string; qty: number; unitCost: number }[], purchaseId = randomUUID()) {
  return call(cookie, '/api/purchases', 'POST', { id: purchaseId, supplierId, paidFrom: 'outside', lines });
}

beforeAll(async () => {
  await clearTables(db);
  await seed(db, PASSWORD);
  await db.update(users).set({ canPurchase: true }).where(eq(users.username, 'mohamed'));
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
  for (const p of await db.select().from(products)) id[p.name] = p.id;
  for (const s of await db.select().from(suppliers)) id[s.name] = s.id;
});

afterAll(async () => {
  await db.$client.end();
});

describe('opening stock, 1 Dec', () => {
  it('iO9 0 (last 850, مخزن الهدى), Ugreen 35 × 120 (النيل), Braun 2 × 550 (مخزن الهدى) → 37 pieces, 5,300 at cost', async () => {
    const res = await call(owner, '/api/opening-stock', 'POST', {
      rows: [
        { productId: id['Oral-B iO9'], qty: 0, unitCost: EGP(850), supplierId: id['مخزن الهدى'] },
        { productId: id['Ugreen Tracker'], qty: 35, unitCost: EGP(120), supplierId: id['النيل للإلكترونيات'] },
        { productId: id['Braun Thermoscan 7'], qty: 2, unitCost: EGP(550), supplierId: id['مخزن الهدى'] },
      ],
    });
    expect(res.status).toBe(200);

    const home = await json<HomeSummary>(await call(owner, '/api/home'));
    expect(home.stock).toEqual({ pieces: 37, value: EGP(5_300), products: 3 });
    expect(home.operations).toEqual([expect.objectContaining({ kind: 'opening', products: 3, pieces: 37, value: EGP(5_300), correction: false })]);

    const io9 = await product('Oral-B iO9');
    expect(io9).toMatchObject({ onHand: 0, avgCost: EGP(850), lastCost: EGP(850), lastSupplierId: id['مخزن الهدى'] });
    expect(await db.select().from(stockMovements).where(eq(stockMovements.productId, io9.id))).toEqual([]); // 0 pieces: no movement
    expect(await costRows(io9.id)).toEqual([expect.objectContaining({ price: EGP(850), source: 'opening', supplierId: id['مخزن الهدى'] })]);

    const moves = await db.select().from(stockMovements).where(eq(stockMovements.type, 'opening'));
    expect(moves.map((m) => m.qtyDelta).sort()).toEqual([2, 35]);
  });

  it('refuses a second opening for the same product unless it is a correction, and corrects with new rows', async () => {
    const braun = id['Braun Thermoscan 7']!;
    const again = await call(owner, '/api/opening-stock', 'POST', { rows: [{ productId: braun, qty: 3, unitCost: EGP(550), supplierId: id['مخزن الهدى'] }] });
    expect(again.status).toBe(409);
    expect((await json<{ error: string }>(again)).error).toBe('opening_exists');

    // Correction 2 → 3 pieces, then back to 2: adjustment movements, old rows kept.
    for (const qty of [3, 2]) {
      const fix = await call(owner, '/api/opening-stock', 'POST', { rows: [{ productId: braun, qty, unitCost: EGP(550), supplierId: id['مخزن الهدى'], redo: true }] });
      expect(fix.status).toBe(200);
    }
    const moves = await db.select().from(stockMovements).where(eq(stockMovements.productId, braun)).orderBy(stockMovements.createdAt);
    expect(moves.map((m) => [m.type, m.qtyDelta])).toEqual([['opening', 2], ['adjustment', 1], ['adjustment', -1]]);
    expect(await product('Braun Thermoscan 7')).toMatchObject({ onHand: 2, avgCost: EGP(550) });
    expect(await costRows(braun)).toHaveLength(3);

    // Employees can't enter or see the opening stock.
    expect((await call(mohamed, '/api/opening-stock')).status).toBe(403);
    expect((await call(mohamed, '/api/opening-stock', 'POST', { rows: [] })).status).toBe(403);
  });
});

describe('purchase P-0001, 3 Dec', () => {
  it('from النيل: iO9 5 × 950, Ugreen 10 × 120 → 5,950; stock 5 / 45; iO9 avg 950; history 850 → 950, none for Ugreen', async () => {
    const res = await buy(owner, id['النيل للإلكترونيات']!, [
      { productId: id['Oral-B iO9']!, qty: 5, unitCost: EGP(950) },
      { productId: id['Ugreen Tracker']!, qty: 10, unitCost: EGP(120) },
    ]);
    expect(res.status).toBe(201);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(purchase).toMatchObject({ number: 1, total: EGP(5_950), supplierName: 'النيل للإلكترونيات', paidFrom: 'outside', cancelledAt: null, cancellable: true });
    expect(purchase.lines.map((l) => [l.productName, l.qty, l.unitCost, l.onHandAfter])).toEqual([
      ['Oral-B iO9', 5, EGP(950), 5],
      ['Ugreen Tracker', 10, EGP(120), 45],
    ]);
    expect(purchase.lines[0]).toMatchObject({ costChanged: true, lastCostBefore: EGP(850), lastSupplierNameBefore: 'مخزن الهدى', avgCostAfter: EGP(950) });

    expect(await product('Oral-B iO9')).toMatchObject({ onHand: 5, avgCost: EGP(950), lastCost: EGP(950), lastSupplierId: id['النيل للإلكترونيات'] });
    expect(await product('Ugreen Tracker')).toMatchObject({ onHand: 45, avgCost: EGP(120), lastCost: EGP(120), lastSupplierId: id['النيل للإلكترونيات'] });

    const io9History = await costRows(id['Oral-B iO9']!);
    expect(io9History.map((h) => [h.price, h.source, h.supplierId])).toEqual([
      [EGP(850), 'opening', id['مخزن الهدى']],
      [EGP(950), 'purchase', id['النيل للإلكترونيات']],
    ]);
    expect(await costRows(id['Ugreen Tracker']!)).toHaveLength(1); // same 120: no new row

    const home = await json<HomeSummary>(await call(owner, '/api/home'));
    expect(home.stock).toMatchObject({ pieces: 52, value: EGP(5_300 + 5_950) });

    // Supplier page: one purchase, this month's total, prices compared with مخزن الهدى.
    const nile = await json<SupplierDetail>(await call(owner, `/api/suppliers/${id['النيل للإلكترونيات']}`));
    expect(nile.supplier.purchaseCount).toBe(1);
    expect(nile.monthTotal).toBe(EGP(5_950));
    expect(nile.lastPurchase).toMatchObject({ number: 1 });
    const io9Row = nile.products.find((p) => p.name === 'Oral-B iO9')!;
    expect(io9Row).toMatchObject({ price: EGP(950), purchaseNumber: 1, other: { supplierName: 'مخزن الهدى', price: EGP(850), source: 'opening' } });
    expect(nile.products.find((p) => p.name === 'Ugreen Tracker')).toMatchObject({ price: EGP(120), other: null });
  });

  it('weighted average with stock on hand: Ugreen 45 × 120 + 5 × 130 → 121; negative stock counts as 0', async () => {
    const res = await buy(owner, id['مخزن الهدى']!, [{ productId: id['Ugreen Tracker']!, qty: 5, unitCost: EGP(130) }]);
    expect(res.status).toBe(201);
    expect(await product('Ugreen Tracker')).toMatchObject({ onHand: 50, avgCost: EGP(121), lastCost: EGP(130) });

    // Sold past the stock (block 04 writes sales; here a sale movement and its cache are set up by hand).
    const braun = await product('Braun Thermoscan 7');
    const [ownerRow] = await db.select().from(users).where(eq(users.username, 'owner'));
    await db.insert(stockMovements).values({ productId: braun.id, type: 'sale', qtyDelta: -3, unitCost: braun.avgCost, createdBy: ownerRow!.id });
    await db.update(products).set({ onHand: -1 }).where(eq(products.id, braun.id));
    expect((await buy(owner, id['النيل للإلكترونيات']!, [{ productId: braun.id, qty: 4, unitCost: EGP(600) }])).status).toBe(201);
    expect(await product('Braun Thermoscan 7')).toMatchObject({ onHand: 3, avgCost: EGP(600) }); // (0 × 550 + 4 × 600) ÷ 4

    expect(weightedAverage(-5, 55_000, 4, 60_000)).toBe(60_000);
    expect(weightedAverage(45, 12_000, 5, 13_000)).toBe(12_100);
    expect(weightedAverage(2, 100, 1, 101)).toBe(100); // 100.33 → 100
    expect(weightedAverage(1, 100, 1, 101)).toBe(101); // 100.5 → 101 (Math.round)

    // Once the product moved, its opening can't be corrected any more.
    const redo = await call(owner, '/api/opening-stock', 'POST', { rows: [{ productId: braun.id, qty: 5, unitCost: EGP(550), supplierId: null, redo: true }] });
    expect(redo.status).toBe(409);
    expect((await json<{ error: string }>(redo)).error).toBe('redo_closed');
  });

  it('refuses a missing supplier, an empty purchase, a bad quantity and the same product twice', async () => {
    const io9 = id['Oral-B iO9']!;
    const nile = id['النيل للإلكترونيات']!;
    const before = await db.select().from(purchases);
    expect((await call(owner, '/api/purchases', 'POST', { id: randomUUID(), paidFrom: 'outside', lines: [{ productId: io9, qty: 1, unitCost: 1 }] })).status).toBe(400);
    expect((await buy(owner, nile, [])).status).toBe(400);
    expect((await buy(owner, nile, [{ productId: io9, qty: 0, unitCost: EGP(950) }])).status).toBe(400);
    expect((await buy(owner, nile, [{ productId: io9, qty: 1.5, unitCost: EGP(950) }])).status).toBe(400);
    expect((await buy(owner, nile, [{ productId: io9, qty: 1, unitCost: -1 }])).status).toBe(400);
    const twice = await buy(owner, nile, [
      { productId: io9, qty: 1, unitCost: EGP(950) },
      { productId: io9, qty: 2, unitCost: EGP(950) },
    ]);
    expect(twice.status).toBe(400);
    expect(await db.select().from(purchases)).toHaveLength(before.length);
  });
});

describe('duplicate submission', () => {
  it('the same purchase sent twice (and at the same moment) is saved once; stock not doubled', async () => {
    const purchaseId = randomUUID();
    const lines = [{ productId: id['Oral-B iO9']!, qty: 2, unitCost: EGP(950) }];
    const before = await product('Oral-B iO9');

    const [a, b] = await Promise.all([buy(owner, id['النيل للإلكترونيات']!, lines, purchaseId), buy(owner, id['النيل للإلكترونيات']!, lines, purchaseId)]);
    const c = await buy(owner, id['النيل للإلكترونيات']!, lines, purchaseId);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(c.status).toBe(200);
    const numbers = await Promise.all([a, b, c].map(async (r) => (await json<{ purchase: PurchaseView }>(r)).purchase.number));
    expect(new Set(numbers).size).toBe(1);

    expect(await db.select().from(purchases).where(eq(purchases.id, purchaseId))).toHaveLength(1);
    expect((await product('Oral-B iO9')).onHand).toBe(before.onHand + 2);
  });
});

describe('cancel a purchase (owner)', () => {
  it('puts stock, average cost, last cost and last supplier back exactly; the purchase stays, marked cancelled', async () => {
    const io9Before = await product('Oral-B iO9');
    const ugBefore = await product('Ugreen Tracker');
    const historyBefore = await costRows(io9Before.id);

    const res = await buy(mohamed, id['مخزن الهدى']!, [
      { productId: io9Before.id, qty: 3, unitCost: EGP(900) },
      { productId: ugBefore.id, qty: 7, unitCost: EGP(130) },
    ]);
    expect(res.status).toBe(201);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(await product('Oral-B iO9')).toMatchObject({ onHand: io9Before.onHand + 3, lastCost: EGP(900), lastSupplierId: id['مخزن الهدى'] });

    // Only the owner cancels.
    expect((await call(mohamed, `/api/purchases/${purchase.id}/cancel`, 'POST')).status).toBe(403);
    const cancel = await call(owner, `/api/purchases/${purchase.id}/cancel`, 'POST');
    expect(cancel.status).toBe(200);
    expect((await json<{ purchase: PurchaseView }>(cancel)).purchase).toMatchObject({ cancellable: false, cancelledByName: 'صاحب المحل' });

    const pick = (p: typeof io9Before) => ({ onHand: p.onHand, avgCost: p.avgCost, lastCost: p.lastCost, lastSupplierId: p.lastSupplierId });
    expect(pick(await product('Oral-B iO9'))).toEqual(pick(io9Before));
    expect(pick(await product('Ugreen Tracker'))).toEqual(pick(ugBefore));

    const [row] = await db.select().from(purchases).where(eq(purchases.id, purchase.id));
    expect(row!.cancelledAt).not.toBeNull();
    const moves = await db.select().from(stockMovements).where(eq(stockMovements.productId, io9Before.id));
    expect(moves.filter((m) => m.qtyDelta === 3 || m.qtyDelta === -3)).toHaveLength(2); // the purchase and its reversal, both kept

    const history = await costRows(io9Before.id);
    expect(history.slice(0, historyBefore.length)).toEqual(historyBefore); // nothing deleted
    expect(history.slice(historyBefore.length).map((h) => [h.price, h.source, h.reason])).toEqual([
      [EGP(900), 'purchase', null],
      [EGP(950), 'manual', `إلغاء شراء P-${String(purchase.number).padStart(4, '0')}`],
    ]);

    // Cancelled purchases don't count for the supplier; cancelling twice is refused.
    const huda = await json<SupplierDetail>(await call(owner, `/api/suppliers/${id['مخزن الهدى']}`));
    expect(huda.purchases.find((p) => p.id === purchase.id)).toMatchObject({ cancelled: true });
    expect(huda.monthTotal).toBe(EGP(5 * 130)); // only the Ugreen 5 × 130 purchase
    expect((await call(owner, `/api/purchases/${purchase.id}/cancel`, 'POST')).status).toBe(409);
  });

  it('is refused once one of its products moved again', async () => {
    const first = await json<{ purchase: PurchaseView }>(await buy(owner, id['النيل للإلكترونيات']!, [{ productId: id['Oral-B iO9']!, qty: 1, unitCost: EGP(950) }]));
    await buy(owner, id['النيل للإلكترونيات']!, [{ productId: id['Oral-B iO9']!, qty: 1, unitCost: EGP(960) }]);
    const before = await product('Oral-B iO9');

    const detail = await json<{ purchase: PurchaseView }>(await call(owner, `/api/purchases/${first.purchase.id}`));
    expect(detail.purchase.cancellable).toBe(false);
    const res = await call(owner, `/api/purchases/${first.purchase.id}/cancel`, 'POST');
    expect(res.status).toBe(409);
    expect((await json<{ error: string }>(res)).error).toBe('moved_since');
    expect(await product('Oral-B iO9')).toEqual(before);
  });
});

describe('who may purchase, and what employees see', () => {
  const noCosts = (row: object) => {
    for (const field of ['unitCost', 'lastCostBefore', 'lastSupplierNameBefore', 'costChanged', 'avgCostAfter', 'avgCost', 'lastCost', 'lastSupplierId', 'lastSupplierName', 'supplierPrices']) {
      expect(row).not.toHaveProperty(field);
    }
  };

  it('employee without "purchase" gets 403; one with it purchases but gets no cost data back', async () => {
    const line = [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(125) }];
    expect((await buy(ahmed, id['النيل للإلكترونيات']!, line)).status).toBe(403);
    expect((await call(ahmed, '/api/suppliers')).status).toBe(403);
    expect((await call(ahmed, '/api/suppliers', 'POST', { name: 'مورّد جديد' })).status).toBe(403);

    const res = await buy(mohamed, id['النيل للإلكترونيات']!, line);
    expect(res.status).toBe(201);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(purchase.total).toBe(EGP(125)); // the total paid is shown
    expect(purchase).not.toHaveProperty('cancellable');
    for (const l of purchase.lines) noCosts(l);
    for (const l of (await json<{ purchase: PurchaseView }>(await call(mohamed, `/api/purchases/${purchase.id}`))).purchase.lines) noCosts(l);

    // Products: stock yes, costs and suppliers no.
    const list = (await json<{ products: Product[] }>(await call(mohamed, '/api/products'))).products;
    for (const p of list) noCosts(p);
    expect(list.find((p) => p.name === 'Ugreen Tracker')!.onHand).toBeGreaterThan(0);
    const detail = await json<Record<string, unknown>>(await call(mohamed, `/api/products/${id['Oral-B iO9']}`));
    noCosts(detail.product as object);
    expect(detail).not.toHaveProperty('supplierPrices');
    expect(detail).not.toHaveProperty('history');
    expect(JSON.stringify(detail.movements)).not.toMatch(/unitCost|price/i);

    // Suppliers: names of the active ones only; adds one by name; the rest is the owner's.
    const options = (await json<{ suppliers: Record<string, unknown>[] }>(await call(mohamed, '/api/suppliers'))).suppliers;
    expect(Object.keys(options[0]!).sort()).toEqual(['area', 'id', 'name']);
    const added = await call(mohamed, '/api/suppliers', 'POST', { name: 'سنتر الأمل', phone: '0100' });
    expect(added.status).toBe(201);
    const created = (await json<{ supplier: { id: string; name: string } }>(added)).supplier;
    expect(created.name).toBe('سنتر الأمل');
    expect((await db.select().from(suppliers).where(eq(suppliers.id, created.id)))[0]!.phone).toBeNull();
    expect((await call(mohamed, `/api/suppliers/${created.id}`)).status).toBe(403);
    expect((await call(mohamed, `/api/suppliers/${created.id}`, 'PATCH', { active: false })).status).toBe(403);
    expect((await call(mohamed, '/api/home')).status).toBe(403);

    // Another employee's purchase is not theirs to open.
    const ownerPurchase = (await db.select().from(purchases).where(eq(purchases.number, 1)))[0]!;
    expect((await call(mohamed, `/api/purchases/${ownerPurchase.id}`)).status).toBe(404);
  });

  it('an employee given "see costs" gets them back', async () => {
    await db.update(users).set({ canViewCosts: true }).where(eq(users.username, 'mohamed'));
    const res = await buy(mohamed, id['النيل للإلكترونيات']!, [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(125) }]);
    const { purchase } = await json<{ purchase: PurchaseView }>(res);
    expect(purchase.lines[0]).toHaveProperty('unitCost', EGP(125));
    const detail = await json<Record<string, unknown>>(await call(mohamed, `/api/products/${id['Oral-B iO9']}`));
    expect(detail).toHaveProperty('supplierPrices');
    await db.update(users).set({ canViewCosts: false }).where(eq(users.username, 'mohamed'));
  });
});

describe('suppliers (owner)', () => {
  it('same name after normalising is refused; deactivated suppliers are hidden from new purchases, never deleted', async () => {
    expect((await call(owner, '/api/suppliers', 'POST', { name: '  مخزن  الهدي ' })).status).toBe(409); // ى / ي, spaces
    expect((await call(owner, '/api/suppliers', 'POST', { name: '' })).status).toBe(400);

    const huda = id['مخزن الهدى']!;
    expect((await call(owner, `/api/suppliers/${huda}`, 'PATCH', { active: false, phone: '01001234567' })).status).toBe(200);
    const options = (await json<{ suppliers: { id: string }[] }>(await call(mohamed, '/api/suppliers'))).suppliers;
    expect(options.map((s) => s.id)).not.toContain(huda);
    const refused = await buy(owner, huda, [{ productId: id['Ugreen Tracker']!, qty: 1, unitCost: EGP(120) }]);
    expect(refused.status).toBe(400);
    expect((await json<{ error: string }>(refused)).error).toBe('supplier_inactive');

    const all = (await json<{ suppliers: { id: string; active: boolean; phone: string | null }[] }>(await call(owner, '/api/suppliers'))).suppliers;
    expect(all.find((s) => s.id === huda)).toMatchObject({ active: false, phone: '01001234567' });
    expect((await call(owner, `/api/suppliers/${huda}`, 'PATCH', { active: true })).status).toBe(200);
  });
});
