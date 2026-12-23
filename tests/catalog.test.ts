// Block 02 "done when": search matches (Arabic variants and every barcode), a barcode never belongs to two
// products, a price change adds a history row and keeps the old one, employees never get costs, the
// supplier or the price history, and only allowed users add / edit products. December story (seed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { seed } from '../src/server/db/seed.ts';
import { priceHistory, products, suppliers, users } from '../src/server/db/schema.ts';
import { createApp } from '../src/server/app.ts';
import { matchesSearch, type PriceChange, type Product } from '../src/shared/products.ts';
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
  it('matches name / second name with Arabic letter variants, and any barcode exactly', async () => {
    const all = await list(ahmed);
    const io9 = byName(all, 'Oral-B iO9');
    const find = (q: string) => all.filter((p) => matchesSearch(p, q)).map((p) => p.name);

    expect(find('اورال')).toEqual(['Oral-B iO9']); // altName "فرشاة أورال بي"
    expect(find('فرشاه')).toEqual(['Oral-B iO9']); // ة typed as ه
    expect(find('oral-b')).toEqual(['Oral-B iO9']); // case ignored
    expect(find('براون')).toEqual(['Braun Thermoscan 7']);
    expect(matchesSearch({ name: 'مكوى', altName: null, barcodes: [] }, 'مكوي')).toBe(true); // ى / ي
    expect(matchesSearch({ name: 'مكوي', altName: null, barcodes: [] }, 'مكوى')).toBe(true);

    // A second barcode: both of the product's barcodes find it, a part of one does not.
    const added = await call(owner, `/api/products/${io9.id}/barcodes`, 'POST', { barcode: '4210201999999' });
    expect(added.status).toBe(200);
    const again = await list(ahmed);
    const findAgain = (q: string) => again.filter((p) => matchesSearch(p, q)).map((p) => p.name);
    expect(findAgain('4210201437963')).toEqual(['Oral-B iO9']);
    expect(findAgain('4210201999999')).toEqual(['Oral-B iO9']);
    expect(findAgain('421020143')).toEqual([]);
    expect(findAgain('٤٢١٠٢٠١٤٣٧٩٦٣')).toEqual(['Oral-B iO9']); // Arabic digits

    // The scan lookup is exact too.
    expect((await call(ahmed, '/api/products/lookup?barcode=4210201999999')).status).toBe(200);
    const unknown = await call(ahmed, '/api/products/lookup?barcode=421020143');
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: string }).error).toBe('unknown_barcode');
  });
});

describe('one barcode, one product', () => {
  it('refuses a barcode that is already on another product, on create and on add-barcode', async () => {
    const all = await list(owner);
    const braun = byName(all, 'Braun Thermoscan 7');

    const create = await call(owner, '/api/products', 'POST', {
      name: 'فرشاة جديدة',
      defaultPrice: 50_000,
      minPrice: 40_000,
      barcodes: ['4210201437963'],
    });
    expect(create.status).toBe(409);
    const body = (await create.json()) as { error: string; message: string; product: Product };
    expect(body.error).toBe('barcode_taken');
    expect(body.message).toContain('Oral-B iO9');
    expect(body.product.name).toBe('Oral-B iO9');
    expect((await list(owner)).length).toBe(all.length); // nothing created

    const add = await call(mohamed, `/api/products/${braun.id}/barcodes`, 'POST', { barcode: '4210201437963' });
    expect(add.status).toBe(409);
    expect(byName(await list(owner), 'Braun Thermoscan 7').barcodes).toEqual(['4022167700124']);
  });

  it('warns about the same name after normalising, and creates it only when confirmed', async () => {
    const product = { name: '  ORAL-B   io9 ', defaultPrice: 100_000, minPrice: 90_000 };
    const warned = await call(owner, '/api/products', 'POST', product);
    expect(warned.status).toBe(409);
    const body = (await warned.json()) as { error: string; similar: Product[] };
    expect(body.error).toBe('similar_name');
    expect(body.similar.map((p) => p.name)).toEqual(['Oral-B iO9']);

    const created = await call(owner, '/api/products', 'POST', { ...product, confirmSimilar: true });
    expect(created.status).toBe(201);
    const { product: p } = (await created.json()) as { product: Product };
    expect(p).toMatchObject({ name: 'ORAL-B io9', defaultPrice: 100_000, minPrice: 90_000, barcodes: [], lastCost: null, avgCost: 0 });
    const rows = await db.select().from(priceHistory).where(eq(priceHistory.productId, p.id));
    expect(rows).toEqual([expect.objectContaining({ kind: 'sell', price: 100_000, minPrice: 90_000, source: 'manual', reason: 'منتج جديد' })]);
  });
});

describe('selling price change (owner)', () => {
  it('iO9 1,200 → 1,250 "سعر الشراء زاد": updates the product, adds a row, keeps the old one', async () => {
    const io9 = byName(await list(owner), 'Oral-B iO9');
    const before = await db.select().from(priceHistory).where(eq(priceHistory.productId, io9.id));
    expect(before).toHaveLength(1);

    const res = await call(owner, `/api/products/${io9.id}/price`, 'POST', { defaultPrice: 125_000, minPrice: 105_000, reason: 'سعر الشراء زاد' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { product: Product }).product).toMatchObject({ defaultPrice: 125_000, minPrice: 105_000 });

    const [row] = await db.select().from(products).where(eq(products.id, io9.id));
    expect(row).toMatchObject({ defaultPrice: 125_000, minPrice: 105_000 });

    const detail = (await (await call(owner, `/api/products/${io9.id}`)).json()) as { history: PriceChange[] };
    expect(detail.history.map((h) => [h.kind, h.price, h.minPrice, h.source, h.reason, h.createdByName])).toEqual([
      ['sell', 120_000, 105_000, 'opening', 'أول سعر على السيستم', 'صاحب المحل'],
      ['sell', 125_000, 105_000, 'manual', 'سعر الشراء زاد', 'صاحب المحل'],
    ]);
    const old = await db.select().from(priceHistory).where(eq(priceHistory.id, before[0]!.id));
    expect(old).toEqual(before); // untouched
  });

  it('refuses a missing reason, min above selling, and anyone but the owner', async () => {
    const ugreen = byName(await list(owner), 'Ugreen Tracker');
    const path = `/api/products/${ugreen.id}/price`;
    expect((await call(owner, path, 'POST', { defaultPrice: 22_000, minPrice: 18_000 })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 22_000, minPrice: 18_000, reason: '   ' })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 20_000, minPrice: 21_000, reason: 'السوق اتغير' })).status).toBe(400);
    expect((await call(owner, path, 'POST', { defaultPrice: 0, minPrice: 0, reason: 'السوق اتغير' })).status).toBe(400);
    expect((await call(ahmed, path, 'POST', { defaultPrice: 22_000, minPrice: 18_000, reason: 'السوق اتغير' })).status).toBe(403);
    expect((await call(mohamed, path, 'POST', { defaultPrice: 22_000, minPrice: 18_000, reason: 'السوق اتغير' })).status).toBe(403);

    const [row] = await db.select().from(products).where(eq(products.id, ugreen.id));
    expect(row).toMatchObject({ defaultPrice: 20_000, minPrice: 17_000 });
    expect(await db.select().from(priceHistory).where(eq(priceHistory.productId, ugreen.id))).toHaveLength(1);
  });
});

describe('what employees see', () => {
  it('never sends costs, the supplier or the price history to employees; they do get the min price', async () => {
    const [supplier] = await db.select().from(suppliers).limit(1);
    await db.update(products).set({ avgCost: 95_000, lastCost: 95_000, lastSupplierId: supplier!.id }).where(eq(products.name, 'Oral-B iO9'));

    for (const cookie of [ahmed, mohamed]) {
      const io9 = byName(await list(cookie), 'Oral-B iO9');
      for (const p of [io9, ((await (await call(cookie, `/api/products/${io9.id}`)).json()) as { product: Product }).product]) {
        expect(p).not.toHaveProperty('avgCost');
        expect(p).not.toHaveProperty('lastCost');
        expect(p).not.toHaveProperty('lastSupplierId');
        expect(p).toMatchObject({ defaultPrice: 125_000, minPrice: 105_000 });
      }
      expect(await (await call(cookie, `/api/products/${io9.id}`)).json()).not.toHaveProperty('history');
      const found = (await (await call(cookie, '/api/products/lookup?barcode=4210201437963')).json()) as { product: Product };
      expect(found.product).not.toHaveProperty('avgCost');
      expect(found.product).not.toHaveProperty('lastSupplierId');
    }

    const io9 = byName(await list(owner), 'Oral-B iO9');
    expect(io9).toMatchObject({ avgCost: 95_000, lastCost: 95_000, lastSupplierId: supplier!.id });
    expect(await (await call(owner, `/api/products/${io9.id}`)).json()).toHaveProperty('history');
  });
});

describe('who adds and edits products', () => {
  it('refuses an employee without "add products"; one with it creates and edits, but no prices or barcode removal', async () => {
    const newProduct = { name: 'شاحن أنكر 20 وات', altName: 'Anker charger', category: 'إكسسوارات موبايل', defaultPrice: 45_000, minPrice: 40_000, barcodes: ['0194644098728'] };
    expect((await call(ahmed, '/api/products', 'POST', newProduct)).status).toBe(403);

    const created = await call(mohamed, '/api/products', 'POST', newProduct);
    expect(created.status).toBe(201);
    const { product } = (await created.json()) as { product: Product };
    expect(product).toMatchObject({ name: 'شاحن أنكر 20 وات', barcodes: ['0194644098728'] });
    expect(product).not.toHaveProperty('avgCost');

    expect((await call(ahmed, `/api/products/${product.id}`, 'PATCH', { name: 'x' })).status).toBe(403);
    expect((await call(ahmed, `/api/products/${product.id}/barcodes`, 'POST', { barcode: '123456' })).status).toBe(403);

    const edited = await call(mohamed, `/api/products/${product.id}`, 'PATCH', { name: 'شاحن أنكر 20W', altName: '', category: 'شواحن' });
    expect(edited.status).toBe(200);
    expect(((await edited.json()) as { product: Product }).product).toMatchObject({ name: 'شاحن أنكر 20W', altName: null, category: 'شواحن' });

    // Prices are never changed by an edit, nor by an employee.
    expect((await call(mohamed, `/api/products/${product.id}`, 'PATCH', { defaultPrice: 1 })).status).toBe(400);
    expect((await call(mohamed, `/api/products/${product.id}/price`, 'POST', { defaultPrice: 50_000, minPrice: 40_000, reason: 'السوق اتغير' })).status).toBe(403);

    // Adding a barcode is allowed; removing one is the owner's.
    expect((await call(mohamed, `/api/products/${product.id}/barcodes`, 'POST', { barcode: '0194644098735' })).status).toBe(200);
    expect((await call(mohamed, `/api/products/${product.id}/barcodes`, 'DELETE', { barcode: '0194644098735' })).status).toBe(403);
    const removed = await call(owner, `/api/products/${product.id}/barcodes`, 'DELETE', { barcode: '0194644098735' });
    expect(((await removed.json()) as { product: Product }).product.barcodes).toEqual(['0194644098728']);

    const [row] = await db.select().from(products).where(eq(products.id, product.id));
    expect(row).toMatchObject({ defaultPrice: 45_000, minPrice: 40_000, onHand: 0 });
    const categories = ((await (await call(ahmed, '/api/products/categories')).json()) as { categories: string[] }).categories;
    expect(categories).toContain('شواحن');
  });
});
