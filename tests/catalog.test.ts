// Block 02 "done when": search matches (Arabic variants and the barcode), a price change adds a history row
// and keeps the old one, employees never get costs, the supplier or the price history, and only allowed users
// add / edit products. December story (seed). Owner adjustments 2026-12-23: every product gets one shop
// barcode (EAN-13, starts with 2, unique) made by the server; no typed barcodes, no minimum price.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { priceHistory, productBarcodes, products, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { matchesSearch, type PriceChange, type Product } from '../src/shared/products.ts';
import { ean13CheckDigit, ean13Modules, isEan13, shopBarcode } from '../src/shared/barcode.ts';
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

async function list(cookie: string) {
  return ((await (await call(cookie, '/api/products')).json()) as { products: Product[] }).products;
}

const byName = (all: Product[], name: string) => all.find((p) => p.name === name)!;

let owner: string;
let ahmed: string; // employee without "add products"
let mohamed: string; // employee given "add products" below

beforeAll(async () => {
  await clearTables(db);
  await seed(db, PASSWORD);
  await db.update(users).set({ canAddProducts: true }).where(eq(users.username, 'mohamed'));
  [owner, ahmed, mohamed] = await Promise.all([login('owner'), login('ahmed'), login('mohamed')]);
});

afterAll(async () => {
  await db.$client.end();
});

describe('search', () => {
  it('matches name / second name with Arabic letter variants, and the shop barcode exactly', async () => {
    const all = await list(ahmed);
    const io9 = byName(all, 'Oral-B iO9');
    const find = (q: string) => all.filter((p) => matchesSearch(p, q)).map((p) => p.name);

    expect(find('اورال')).toEqual(['Oral-B iO9']); // altName "فرشاة أورال بي"
    expect(find('فرشاه')).toEqual(['Oral-B iO9']); // ة typed as ه
    expect(find('oral-b')).toEqual(['Oral-B iO9']); // case ignored
    expect(find('براون')).toEqual(['Braun Thermoscan 7']);
    expect(matchesSearch({ name: 'مكوى', altName: null, barcode: null }, 'مكوي')).toBe(true); // ى / ي
    expect(matchesSearch({ name: 'مكوي', altName: null, barcode: null }, 'مكوى')).toBe(true);

    // The barcode finds it exactly (also typed with Arabic digits); a part of it does not.
    const code = io9.barcode!;
    expect(find(code)).toEqual(['Oral-B iO9']);
    expect(find(code.slice(0, 9))).toEqual([]);
    expect(find(code.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))))).toEqual(['Oral-B iO9']);

    // The scan lookup is exact too; an unknown (e.g. factory) code is not ours.
    const found = await call(ahmed, `/api/products/lookup?barcode=${code}`);
    expect(found.status).toBe(200);
    expect(((await found.json()) as { product: Product }).product.name).toBe('Oral-B iO9');
    const unknown = await call(ahmed, '/api/products/lookup?barcode=4210201437963');
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: string }).error).toBe('unknown_barcode');
  });
});

describe('shop barcodes', () => {
  it('EAN-13: check digit, "20" + the number, 95 modules', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1); // a known EAN-13: 4006381333931
    expect(isEan13('4006381333931')).toBe(true);
    expect(isEan13('4006381333932')).toBe(false);
    expect(shopBarcode(1)).toBe('2000000000015');
    expect(shopBarcode(42)).toBe('2000000000428');
    for (const n of [1, 7, 99, 12_345, 9_999_999_999]) expect(isEan13(shopBarcode(n))).toBe(true);
    const bits = ean13Modules('4006381333931');
    expect(bits).toHaveLength(95);
    expect(bits.slice(0, 3) + bits.slice(45, 50) + bits.slice(92)).toBe('10101010101'); // guards
    expect(bits.slice(3, 10)).toBe('0001101'); // 0 (L set; first digit 4 → LGLLGG)
    expect(bits.slice(10, 17)).toBe('0100111'); // 0 (G set)
  });

  it('every new product gets its own valid code from the server; a typed barcode is ignored; codes are unique', async () => {
    const created = await Promise.all(
      Array.from({ length: 25 }, (_, i) => call(owner, '/api/products', 'POST', { name: `منتج تجربة ${i}`, defaultPrice: 1_000, barcodes: ['4210201437963'], barcode: '123' })),
    );
    expect(created.map((r) => r.status)).toEqual(Array(25).fill(201));
    const codes = await Promise.all(created.map(async (r) => ((await r.json()) as { product: Product }).product.barcode!));
    for (const code of codes) {
      expect(code).toMatch(/^20\d{11}$/);
      expect(isEan13(code)).toBe(true);
    }
    expect(new Set(codes).size).toBe(25);

    // One code per product, all different, none of them the typed one.
    const rows = await db.select().from(productBarcodes);
    expect(rows).toHaveLength((await db.select().from(products)).length);
    expect(new Set(rows.map((r) => r.productId)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.barcode)).size).toBe(rows.length);
    expect(rows.map((r) => r.barcode)).not.toContain('4210201437963');
  });

  it('has no way to add, change or remove a barcode', async () => {
    const io9 = byName(await list(owner), 'Oral-B iO9');
    expect((await call(owner, `/api/products/${io9.id}/barcodes`, 'POST', { barcode: '2000000000992' })).status).toBe(404);
    expect((await call(owner, `/api/products/${io9.id}/barcodes`, 'DELETE', { barcode: io9.barcode })).status).toBe(404);
    expect((await call(owner, `/api/products/${io9.id}`, 'PATCH', { barcode: '2000000000992' })).status).toBe(200);
    expect(byName(await list(owner), 'Oral-B iO9').barcode).toBe(io9.barcode);
  });

  it('warns about the same name after normalising, and creates it only when confirmed', async () => {
    const product = { name: '  ORAL-B   io9 ', defaultPrice: 100_000 };
    const warned = await call(owner, '/api/products', 'POST', product);
    expect(warned.status).toBe(409);
    const body = (await warned.json()) as { error: string; similar: Product[] };
    expect(body.error).toBe('similar_name');
    expect(body.similar.map((p) => p.name)).toEqual(['Oral-B iO9']);

    const created = await call(owner, '/api/products', 'POST', { ...product, confirmSimilar: true });
    expect(created.status).toBe(201);
    const { product: p } = (await created.json()) as { product: Product };
    expect(p).toMatchObject({ name: 'ORAL-B io9', defaultPrice: 100_000, lastCost: null, avgCost: 0 });
    expect(isEan13(p.barcode!)).toBe(true);
    const rows = await db.select().from(priceHistory).where(eq(priceHistory.productId, p.id));
    expect(rows).toEqual([expect.objectContaining({ kind: 'sell', price: 100_000, minPrice: null, source: 'manual', reason: 'منتج جديد' })]);
  });
});

describe('selling price change (owner)', () => {
  it('iO9 1,200 → 1,250 "سعر الشراء زاد": updates the product, adds a row, keeps the old one', async () => {
    const io9 = byName(await list(owner), 'Oral-B iO9');
    const before = await db.select().from(priceHistory).where(eq(priceHistory.productId, io9.id));
    expect(before).toHaveLength(1);

    const res = await call(owner, `/api/products/${io9.id}/price`, 'POST', { defaultPrice: 125_000, reason: 'سعر الشراء زاد' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { product: Product }).product).toMatchObject({ defaultPrice: 125_000 });

    const [row] = await db.select().from(products).where(eq(products.id, io9.id));
    expect(row).toMatchObject({ defaultPrice: 125_000 });

    const detail = (await (await call(owner, `/api/products/${io9.id}`)).json()) as { history: PriceChange[] };
    expect(detail.history.map((h) => [h.kind, h.price, h.source, h.reason, h.createdByName])).toEqual([
      ['sell', 120_000, 'opening', 'أول سعر على السيستم', 'صاحب المحل'],
      ['sell', 125_000, 'manual', 'سعر الشراء زاد', 'صاحب المحل'],
    ]);
    expect(detail.history[0]).not.toHaveProperty('minPrice');
    const old = await db.select().from(priceHistory).where(eq(priceHistory.id, before[0]!.id));
    expect(old).toEqual(before); // untouched
  });

  it('refuses a missing reason, a price of 0, the same price, and anyone but the owner', async () => {
    const ugreen = byName(await list(owner), 'Ugreen Tracker');
    const path = `/api/products/${ugreen.id}/price`;
    expect((await call(owner, path, 'POST', { defaultPrice: 22_000 })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 22_000, reason: '   ' })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 0, reason: 'السوق اتغير' })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 20_000, reason: 'السوق اتغير' })).status).toBe(400); // same as now
    expect((await call(ahmed, path, 'POST', { defaultPrice: 22_000, reason: 'السوق اتغير' })).status).toBe(403);
    expect((await call(mohamed, path, 'POST', { defaultPrice: 22_000, reason: 'السوق اتغير' })).status).toBe(403);

    const [row] = await db.select().from(products).where(eq(products.id, ugreen.id));
    expect(row).toMatchObject({ defaultPrice: 20_000 });
    expect(await db.select().from(priceHistory).where(eq(priceHistory.productId, ugreen.id))).toHaveLength(1);
  });
});

describe('what employees see', () => {
  it('never sends costs, the supplier or the price history to employees; they do get the selling price', async () => {
    const [supplier] = await db.select().from(suppliers).limit(1);
    await db.update(products).set({ avgCost: 95_000, lastCost: 95_000, lastSupplierId: supplier!.id }).where(eq(products.name, 'Oral-B iO9'));

    for (const cookie of [ahmed, mohamed]) {
      const io9 = byName(await list(cookie), 'Oral-B iO9');
      for (const p of [io9, ((await (await call(cookie, `/api/products/${io9.id}`)).json()) as { product: Product }).product]) {
        expect(p).not.toHaveProperty('avgCost');
        expect(p).not.toHaveProperty('lastCost');
        expect(p).not.toHaveProperty('lastSupplierId');
        expect(p).toMatchObject({ defaultPrice: 125_000 });
      }
      expect(await (await call(cookie, `/api/products/${io9.id}`)).json()).not.toHaveProperty('history');
      const found = (await (await call(cookie, `/api/products/lookup?barcode=${io9.barcode}`)).json()) as { product: Product };
      expect(found.product).not.toHaveProperty('avgCost');
      expect(found.product).not.toHaveProperty('lastSupplierId');
    }

    const io9 = byName(await list(owner), 'Oral-B iO9');
    expect(io9).toMatchObject({ avgCost: 95_000, lastCost: 95_000, lastSupplierId: supplier!.id });
    expect(await (await call(owner, `/api/products/${io9.id}`)).json()).toHaveProperty('history');
  });
});

describe('who adds and edits products', () => {
  it('refuses an employee without "add products"; one with it creates and edits, but no prices', async () => {
    const newProduct = { name: 'شاحن أنكر 20 وات', altName: 'Anker charger', category: 'إكسسوارات موبايل', defaultPrice: 45_000 };
    expect((await call(ahmed, '/api/products', 'POST', newProduct)).status).toBe(403);

    const created = await call(mohamed, '/api/products', 'POST', newProduct);
    expect(created.status).toBe(201);
    const { product } = (await created.json()) as { product: Product };
    expect(product).toMatchObject({ name: 'شاحن أنكر 20 وات' });
    expect(isEan13(product.barcode!)).toBe(true);
    expect(product).not.toHaveProperty('avgCost');

    expect((await call(ahmed, `/api/products/${product.id}`, 'PATCH', { name: 'x' })).status).toBe(403);

    const edited = await call(mohamed, `/api/products/${product.id}`, 'PATCH', { name: 'شاحن أنكر 20W', altName: '', category: 'شواحن' });
    expect(edited.status).toBe(200);
    expect(((await edited.json()) as { product: Product }).product).toMatchObject({ name: 'شاحن أنكر 20W', altName: null, category: 'شواحن' });

    // Prices are never changed by an edit, nor by an employee.
    expect((await call(mohamed, `/api/products/${product.id}`, 'PATCH', { defaultPrice: 1 })).status).toBe(400);
    expect((await call(mohamed, `/api/products/${product.id}/price`, 'POST', { defaultPrice: 50_000, reason: 'السوق اتغير' })).status).toBe(403);

    const [row] = await db.select().from(products).where(eq(products.id, product.id));
    expect(row).toMatchObject({ defaultPrice: 45_000, onHand: 0 });
    const categories = ((await (await call(ahmed, '/api/products/categories')).json()) as { categories: string[] }).categories;
    expect(categories).toContain('شواحن');
  });
});
