// Block 03: opening stock from the paper notebook (owner only, owner decisions 1–3). Not a purchase.
// Per product, in one transaction for the whole screen:
//  - a price_history cost row, source 'opening' (always: it also marks that the product has its opening),
//  - a stock_movements row type 'opening' when there are pieces (qty_delta can't be 0),
//  - the products cache: on_hand, avg_cost = that cost, last_cost, last_supplier_id (null = "مش فاكر").
// A correction (redo) is allowed while the product has no purchase or sale: the old rows stay; an
// 'adjustment' movement for the difference and a new opening cost row are added.
import { Hono } from 'hono';
import { asc, eq, inArray } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, productBarcodes, products, stockMovements, suppliers } from './db/schema.ts';
import { fail, requireOwner, type AppEnv } from './auth.ts';
import { isPiasters, isUuid, isWhole, readBody } from './body.ts';
import { OPENING_FIX_REASON, openingState } from './ledger.ts';
import { MAX_QTY } from '../shared/stock.ts';
import type { OpeningRow } from '../shared/purchasing.ts';

const MAX_ROWS = 1000;

type Row = { productId: string; qty: number; unitCost: number; supplierId: string | null; redo: boolean };

/** Thrown inside the transaction to refuse the whole screen with a message. */
class Refused extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function readRows(value: unknown): Row[] | string {
  if (!Array.isArray(value) || value.length === 0) return 'اكتب كمية أو سعر لمنتج واحد على الأقل.';
  if (value.length > MAX_ROWS) return `لحد ${MAX_ROWS} منتج في المرة.`;
  const rows: Row[] = [];
  for (const v of value as Record<string, unknown>[]) {
    if (!v || typeof v !== 'object' || !isUuid(v.productId)) return 'البيانات مش مظبوطة.';
    if (!isWhole(v.qty, 0, MAX_QTY)) return 'الكمية لازم تكون رقم صحيح، صفر أو أكتر.';
    // Owner decisions 2–3: every row needs the last cost (also with 0 pieces).
    if (!isPiasters(v.unitCost)) return 'اكتب آخر سعر شراء لكل منتج.';
    if (v.supplierId !== null && v.supplierId !== undefined && !isUuid(v.supplierId)) return 'البيانات مش مظبوطة.';
    if (rows.some((r) => r.productId === v.productId)) return 'نفس المنتج متكرر.';
    rows.push({ productId: v.productId, qty: v.qty, unitCost: v.unitCost, supplierId: (v.supplierId as string | null | undefined) ?? null, redo: v.redo === true });
  }
  return rows;
}

export function openingRoutes(db: Db) {
  const app = new Hono<AppEnv>();
  app.use('*', requireOwner);

  // Every product with its opening (or none yet), and whether a correction is still allowed.
  app.get('/', async (c) => {
    const list = await db.select({ id: products.id, name: products.name, altName: products.altName }).from(products).orderBy(asc(products.name));
    const codes = await db.select({ barcode: productBarcodes.barcode, productId: productBarcodes.productId }).from(productBarcodes).orderBy(asc(productBarcodes.createdAt));
    const state = await openingState(db, list.map((p) => p.id));
    const supplierRows = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);
    const supplierName = new Map(supplierRows.map((s) => [s.id, s.name]));

    const rows: OpeningRow[] = list.map((p) => {
      const s = state.get(p.id)!;
      const latest = s.rows[s.rows.length - 1];
      return {
        productId: p.id,
        name: p.name,
        altName: p.altName,
        barcodes: codes.filter((b) => b.productId === p.id).map((b) => b.barcode),
        opening: latest
          ? { at: s.rows[0]!.at.toISOString(), qty: s.openingQty, unitCost: latest.price, supplierId: latest.supplierId, supplierName: latest.supplierId ? supplierName.get(latest.supplierId)! : null }
          : null,
        canRedo: latest !== undefined && s.otherMovements === 0,
        hasMovements: s.otherMovements > 0,
      };
    });
    return c.json({ products: rows });
  });

  // Saves the whole screen at once, or nothing.
  app.post('/', async (c) => {
    const user = c.get('user');
    const body = await readBody(c);
    if (!body) return fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
    const rows = readRows(body.rows);
    if (typeof rows === 'string') return fail(c, 400, 'invalid_rows', rows);

    const supplierIds = [...new Set(rows.map((r) => r.supplierId).filter((id): id is string => id !== null))];
    const known = supplierIds.length ? await db.select().from(suppliers).where(inArray(suppliers.id, supplierIds)) : [];
    const inactive = known.find((s) => !s.active);
    if (known.length !== supplierIds.length) return fail(c, 400, 'unknown_supplier', 'فيه مورّد مش موجود. حدّث الصفحة وجرّب تاني.');
    if (inactive) return fail(c, 400, 'supplier_inactive', `المورّد "${inactive.name}" متوقف. اختار مورّد تاني أو شغّله من صفحة المورّدين.`);

    try {
      const saved = await db.transaction(async (tx) => {
        const ids = rows.map((r) => r.productId);
        const locked = await tx.select().from(products).where(inArray(products.id, ids)).orderBy(asc(products.id)).for('update');
        if (locked.length !== ids.length) throw new Refused('unknown_product', 'فيه منتج مش موجود. حدّث الصفحة وجرّب تاني.');
        const state = await openingState(tx, ids);
        let count = 0;

        for (const row of rows) {
          const p = locked.find((x) => x.id === row.productId)!;
          const s = state.get(p.id)!;
          const latest = s.rows[s.rows.length - 1];

          if (!latest) {
            // A product bought or sold before its opening can't get one any more (its stock is already moving).
            if (s.otherMovements > 0) throw new Refused('has_movements', `"${p.name}" اتشرى أو اتباع قبل كده، فمينفعش نسجّل له رصيد افتتاحي. الفرق يتصلّح بالجرد.`);
            const [ph] = await tx
              .insert(priceHistory)
              .values({ productId: p.id, kind: 'cost', price: row.unitCost, supplierId: row.supplierId, source: 'opening', createdBy: user.id })
              .returning({ id: priceHistory.id });
            if (row.qty > 0) await tx.insert(stockMovements).values({ productId: p.id, type: 'opening', qtyDelta: row.qty, unitCost: row.unitCost, sourceId: ph!.id, createdBy: user.id });
            await tx.update(products).set({ onHand: p.onHand + row.qty, avgCost: row.unitCost, lastCost: row.unitCost, lastSupplierId: row.supplierId }).where(eq(products.id, p.id));
            count += 1;
            continue;
          }

          // Already has an opening: only a deliberate correction, and only before any purchase or sale.
          if (!row.redo) throw new Refused('opening_exists', `الرصيد الافتتاحي لـ"${p.name}" اتسجل قبل كده.`);
          if (s.otherMovements > 0) throw new Refused('redo_closed', `مينفعش نصحّح الرصيد الافتتاحي لـ"${p.name}": اتشرى أو اتباع منه بعده. الفرق يتصلّح بالجرد.`);
          if (row.qty === p.onHand && row.unitCost === latest.price && row.supplierId === latest.supplierId) continue; // nothing changed
          const [ph] = await tx
            .insert(priceHistory)
            .values({ productId: p.id, kind: 'cost', price: row.unitCost, supplierId: row.supplierId, source: 'opening', reason: OPENING_FIX_REASON, createdBy: user.id })
            .returning({ id: priceHistory.id });
          const diff = row.qty - p.onHand;
          if (diff !== 0) await tx.insert(stockMovements).values({ productId: p.id, type: 'adjustment', qtyDelta: diff, unitCost: row.unitCost, sourceId: ph!.id, createdBy: user.id });
          await tx.update(products).set({ onHand: row.qty, avgCost: row.unitCost, lastCost: row.unitCost, lastSupplierId: row.supplierId }).where(eq(products.id, p.id));
          count += 1;
        }
        return count;
      });
      return c.json({ saved });
    } catch (e) {
      if (e instanceof Refused) return fail(c, 409, e.code, e.message);
      throw e;
    }
  });

  return app;
}
