// Block 02: the product catalog. Prices are never overwritten: a change adds a price_history row.
// Employees never get costs or the supplier (hideCosts) nor the price history (owner only).
// Block 03 adds stock (on_hand, movements) for everyone and the supplier prices for users who see costs.
import { Hono, type Context } from 'hono';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, productBarcodes, products, purchaseLines, purchases, suppliers, users } from './db/schema.ts';
import { fail, requireOwner, requirePermission, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { isUniqueViolation, optionalText, readBody, type Tx } from './body.ts';
import { can, type Me } from '../shared/permissions.ts';
import { costEvents, productMovements, supplierPrices } from './ledger.ts';
import {
  CATEGORY_MAX,
  cleanBarcode,
  isValidBarcode,
  NAME_MAX,
  normalizeText,
  pricesProblem,
  REASON_MAX,
  type PriceChange,
  type Product,
} from '../shared/products.ts';

const MAX_BARCODES = 20;
const NEW_PRODUCT_REASON = 'منتج جديد';

/** One barcode as sent, or null when it isn't a valid one. */
function readBarcode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = cleanBarcode(value);
  return isValidBarcode(code) ? code : null;
}

/** A list of barcodes (duplicates dropped), or null when one of them isn't valid. */
function readBarcodes(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_BARCODES) return null;
  const codes: string[] = [];
  for (const v of value) {
    const code = readBarcode(v);
    if (!code) return null;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

const badBody = (c: Context) => fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
const notFound = (c: Context) => fail(c, 404, 'not_found', 'المنتج ده مش موجود.');
const badName = (c: Context) => fail(c, 400, 'invalid_name', `اكتب اسم المنتج (لحد ${NAME_MAX} حرف).`);
const badAltName = (c: Context) => fail(c, 400, 'invalid_alt_name', `الاسم التاني لحد ${NAME_MAX} حرف.`);
const badCategory = (c: Context) => fail(c, 400, 'invalid_category', `التصنيف لحد ${CATEGORY_MAX} حرف.`);
const badBarcode = (c: Context) => fail(c, 400, 'invalid_barcode', 'الباركود مش مظبوط: أرقام أو حروف إنجليزي من غير مسافات.');

const productColumns = {
  id: products.id,
  name: products.name,
  altName: products.altName,
  category: products.category,
  defaultPrice: products.defaultPrice,
  minPrice: products.minPrice,
  onHand: products.onHand,
  avgCost: products.avgCost,
  lastCost: products.lastCost,
  lastSupplierId: products.lastSupplierId,
  lastSupplierName: suppliers.name,
};

export function productRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  /** Products (all, or the given ids) with their barcodes, ordered by name. */
  async function loadProducts(ids?: string[]): Promise<Product[]> {
    if (ids && ids.length === 0) return [];
    const rows = await db
      .select(productColumns)
      .from(products)
      .leftJoin(suppliers, eq(suppliers.id, products.lastSupplierId))
      .where(ids ? inArray(products.id, ids) : undefined)
      .orderBy(asc(sql`lower(${products.name})`));
    const codes = await db
      .select({ barcode: productBarcodes.barcode, productId: productBarcodes.productId })
      .from(productBarcodes)
      .where(ids ? inArray(productBarcodes.productId, ids) : undefined)
      .orderBy(asc(productBarcodes.createdAt));
    const byProduct = new Map<string, string[]>();
    for (const { barcode, productId } of codes) byProduct.set(productId, [...(byProduct.get(productId) ?? []), barcode]);
    return rows.map((r) => ({ ...r, barcodes: byProduct.get(r.id) ?? [] }));
  }

  async function loadProduct(id: string): Promise<Product | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    return (await loadProducts([id]))[0];
  }

  const view = (user: Me, p: Product) => hideCosts(user, p);

  /** The product a barcode already belongs to, if any. */
  async function barcodeOwner(codes: string[], exceptProductId?: string): Promise<Product | undefined> {
    if (codes.length === 0) return undefined;
    const rows = await db.select({ productId: productBarcodes.productId }).from(productBarcodes).where(inArray(productBarcodes.barcode, codes));
    const other = rows.find((r) => r.productId !== exceptProductId);
    return other && loadProduct(other.productId);
  }

  function barcodeTaken(c: Context<AppEnv>, owner: Product) {
    const message = `الباركود ده متسجل بالظبط على "${owner.name}". مينفعش منتجين بنفس الباركود. لو ده منتج مختلف فعلاً، شيل الباركود أو صححه.`;
    return c.json({ error: 'barcode_taken', message, product: view(c.get('user'), owner) }, 409);
  }

  /** Owner decision 8: products whose name or second name is the same as this name after normalising. */
  async function similarTo(name: string, exceptProductId?: string): Promise<Product[]> {
    const target = normalizeText(name);
    const rows = await db.select({ id: products.id, name: products.name, altName: products.altName }).from(products);
    const ids = rows
      .filter((r) => r.id !== exceptProductId && (normalizeText(r.name) === target || (r.altName !== null && normalizeText(r.altName) === target)))
      .map((r) => r.id);
    return loadProducts(ids);
  }

  function similarFound(c: Context<AppEnv>, similar: Product[]) {
    return c.json(
      {
        error: 'similar_name',
        message: 'فيه منتج متسجل بنفس الاسم. غالباً ده نفس المنتج، حتى لو خلصان.',
        similar: similar.map((p) => view(c.get('user'), p)),
      },
      409,
    );
  }

  async function addSellPrice(tx: Tx | Db, productId: string, price: number, minPrice: number, reason: string, userId: string) {
    await tx.insert(priceHistory).values({ productId, kind: 'sell', price, minPrice, source: 'manual', reason, createdBy: userId });
  }

  // The whole list, for searching on the device.
  app.get('/', async (c) => {
    const user = c.get('user');
    return c.json({ products: (await loadProducts()).map((p) => view(user, p)) });
  });

  // Existing categories (there is no categories table).
  app.get('/categories', async (c) => {
    const rows = await db.selectDistinct({ category: products.category }).from(products).where(isNotNull(products.category)).orderBy(asc(products.category));
    return c.json({ categories: rows.map((r) => r.category!) });
  });

  // Scan screen: exact barcode → product. Never looked up outside the shop.
  app.get('/lookup', async (c) => {
    const code = readBarcode(c.req.query('barcode') ?? '');
    if (!code) return badBarcode(c);
    const [row] = await db.select({ productId: productBarcodes.productId }).from(productBarcodes).where(eq(productBarcodes.barcode, code));
    const product = row && (await loadProduct(row.productId));
    if (!product) return fail(c, 404, 'unknown_barcode', 'الباركود ده مش متسجل عندنا.');
    return c.json({ product: view(c.get('user'), product) });
  });

  // Everyone: the product and its latest stock movements (quantities only). Users who may see costs: where
  // we bought it and at what price. Owner: the price history.
  app.get('/:id', async (c) => {
    const user = c.get('user');
    const product = await loadProduct(c.req.param('id'));
    if (!product) return notFound(c);
    const movements = await productMovements(db, product.id);
    const costs = can(user, 'viewCosts') ? { supplierPrices: supplierPrices((await costEvents(db, [product.id])).get(product.id) ?? []) } : {};
    if (user.role !== 'owner') return c.json({ product: view(user, product), movements, ...costs });

    const rows = await db
      .select({
        id: priceHistory.id,
        kind: priceHistory.kind,
        price: priceHistory.price,
        minPrice: priceHistory.minPrice,
        supplierId: priceHistory.supplierId,
        supplierName: suppliers.name,
        source: priceHistory.source,
        reason: priceHistory.reason,
        createdByName: users.displayName,
        createdAt: priceHistory.createdAt,
        purchaseId: purchases.id,
        purchaseNumber: purchases.number,
        purchasedOn: purchases.purchasedOn,
        purchaseQty: purchaseLines.qty,
        purchaseCancelledAt: purchases.cancelledAt,
      })
      .from(priceHistory)
      .innerJoin(users, eq(users.id, priceHistory.createdBy))
      .leftJoin(suppliers, eq(suppliers.id, priceHistory.supplierId))
      .leftJoin(purchaseLines, and(eq(priceHistory.source, 'purchase'), eq(purchaseLines.id, priceHistory.sourceId)))
      .leftJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
      .where(eq(priceHistory.productId, product.id))
      .orderBy(asc(priceHistory.createdAt));
    const history: PriceChange[] = rows.map(({ purchaseId, purchaseNumber, purchasedOn, purchaseQty, purchaseCancelledAt, ...r }) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      purchase: purchaseId ? { id: purchaseId, number: purchaseNumber!, purchasedOn: purchasedOn!, qty: purchaseQty!, cancelled: purchaseCancelledAt !== null } : null,
    }));
    return c.json({ product: view(user, product), movements, ...costs, history });
  });

  // New product: starts at 0 stock and no cost; its first selling price goes into the history.
  app.post('/', requirePermission('addProducts'), async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body) return badBody(c);

    const name = optionalText(body.name, NAME_MAX);
    if (!name || name === 'invalid') return badName(c);
    const altName = optionalText(body.altName, NAME_MAX);
    if (altName === 'invalid') return badAltName(c);
    const category = optionalText(body.category, CATEGORY_MAX);
    if (category === 'invalid') return badCategory(c);
    const problem = pricesProblem(body.defaultPrice, body.minPrice);
    if (problem) return fail(c, 400, 'invalid_prices', problem);
    const defaultPrice = body.defaultPrice as number;
    const minPrice = body.minPrice as number;
    const barcodes = readBarcodes(body.barcodes);
    if (!barcodes) return badBarcode(c);

    // An exact barcode is refused; a similar name only warns until the user confirms.
    const owner = await barcodeOwner(barcodes);
    if (owner) return barcodeTaken(c, owner);
    if (body.confirmSimilar !== true) {
      const similar = await similarTo(name);
      if (similar.length > 0) return similarFound(c, similar);
    }

    let id: string;
    try {
      id = await db.transaction(async (tx) => {
        const [created] = await tx.insert(products).values({ name, altName, category, defaultPrice, minPrice }).returning({ id: products.id });
        if (barcodes.length > 0) await tx.insert(productBarcodes).values(barcodes.map((barcode) => ({ barcode, productId: created!.id, createdBy: user.id })));
        await addSellPrice(tx, created!.id, defaultPrice, minPrice, NEW_PRODUCT_REASON, user.id);
        return created!.id;
      });
    } catch (e) {
      // Someone saved the same barcode a moment ago.
      const taken = isUniqueViolation(e) && (await barcodeOwner(barcodes));
      if (taken) return barcodeTaken(c, taken);
      throw e;
    }
    return c.json({ product: view(user, (await loadProduct(id))!) }, 201);
  });

  // Name, second name and category only. Prices change through /price (owner, with a reason).
  app.patch('/:id', requirePermission('addProducts'), async (c) => {
    const user = c.get('user');
    const product = await loadProduct(c.req.param('id'));
    if (!product) return notFound(c);
    const body = await readBody(c);
    if (!body) return badBody(c);
    if ('defaultPrice' in body || 'minPrice' in body) {
      return fail(c, 400, 'prices_not_here', 'الأسعار مش بتتغير من هنا. صاحب المحل بيغيّرها من صفحة تاريخ الأسعار مع السبب.');
    }

    const changes: Partial<typeof products.$inferInsert> = {};
    if (body.name !== undefined) {
      const name = optionalText(body.name, NAME_MAX);
      if (!name || name === 'invalid') return badName(c);
      changes.name = name;
    }
    if (body.altName !== undefined) {
      const altName = optionalText(body.altName, NAME_MAX);
      if (altName === 'invalid') return badAltName(c);
      changes.altName = altName;
    }
    if (body.category !== undefined) {
      const category = optionalText(body.category, CATEGORY_MAX);
      if (category === 'invalid') return badCategory(c);
      changes.category = category;
    }

    if (changes.name && normalizeText(changes.name) !== normalizeText(product.name) && body.confirmSimilar !== true) {
      const similar = await similarTo(changes.name, product.id);
      if (similar.length > 0) return similarFound(c, similar);
    }

    if (Object.keys(changes).length > 0) await db.update(products).set(changes).where(eq(products.id, product.id));
    return c.json({ product: view(user, (await loadProduct(product.id))!) });
  });

  // Another barcode for this product (suppliers differ). One barcode never belongs to two products.
  app.post('/:id/barcodes', requirePermission('addProducts'), async (c) => {
    const user = c.get('user');
    const product = await loadProduct(c.req.param('id'));
    if (!product) return notFound(c);
    const body = await readBody(c);
    const barcode = readBarcode(body?.barcode);
    if (!barcode) return badBarcode(c);

    if (!product.barcodes.includes(barcode)) {
      const owner = await barcodeOwner([barcode], product.id);
      if (owner) return barcodeTaken(c, owner);
      try {
        await db.insert(productBarcodes).values({ barcode, productId: product.id, createdBy: user.id });
      } catch (e) {
        const taken = isUniqueViolation(e) && (await barcodeOwner([barcode], product.id));
        if (taken) return barcodeTaken(c, taken);
        if (!isUniqueViolation(e)) throw e; // added to this same product a moment ago: fine
      }
    }
    return c.json({ product: view(user, (await loadProduct(product.id))!) });
  });

  // Owner decision 7: only the owner removes a barcode.
  app.delete('/:id/barcodes', requireOwner, async (c) => {
    const user = c.get('user');
    const product = await loadProduct(c.req.param('id'));
    if (!product) return notFound(c);
    const body = await readBody(c);
    const barcode = readBarcode(body?.barcode);
    if (!barcode || !product.barcodes.includes(barcode)) return fail(c, 404, 'barcode_not_found', 'الباركود ده مش على المنتج ده.');
    await db.delete(productBarcodes).where(and(eq(productBarcodes.barcode, barcode), eq(productBarcodes.productId, product.id)));
    return c.json({ product: view(user, (await loadProduct(product.id))!) });
  });

  // Owner only: new selling + minimum price with a reason. The old history rows stay as they are.
  app.post('/:id/price', requireOwner, async (c) => {
    const user = c.get('user');
    const product = await loadProduct(c.req.param('id'));
    if (!product) return notFound(c);
    const body = await readBody(c);
    if (!body) return badBody(c);
    const problem = pricesProblem(body.defaultPrice, body.minPrice);
    if (problem) return fail(c, 400, 'invalid_prices', problem);
    const reason = optionalText(body.reason, REASON_MAX);
    if (!reason || reason === 'invalid') return fail(c, 400, 'missing_reason', `اكتب سبب التغيير (لحد ${REASON_MAX} حرف).`);
    const defaultPrice = body.defaultPrice as number;
    const minPrice = body.minPrice as number;
    if (defaultPrice === product.defaultPrice && minPrice === product.minPrice) {
      return fail(c, 400, 'same_prices', 'ده نفس السعر الحالي. غيّر سعر البيع أو أقل سعر الأول.');
    }

    await db.transaction(async (tx) => {
      await tx.update(products).set({ defaultPrice, minPrice }).where(eq(products.id, product.id));
      await addSellPrice(tx, product.id, defaultPrice, minPrice, reason, user.id);
    });
    return c.json({ product: view(user, (await loadProduct(product.id))!) });
  });

  return app;
}
