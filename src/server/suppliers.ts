// Block 03: suppliers (owner decision 12). Owner: list with details, add, edit, deactivate / reactivate
// (never deleted). Anyone who may purchase: the active suppliers to pick from, and add one by name (decision 6).
// Owner adjustments 2026-12-23 (owner only): what we still owe each supplier, overdue rests, and payments
// made later ("دفعنا له"), counted against the supplier's whole balance.
import { Hono, type Context } from 'hono';
import { and, asc, count, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { priceHistory, products, purchaseLines, purchases, supplierPayments, suppliers, users } from './db/schema.ts';
import { fail, requireOwner, type AppEnv } from './auth.ts';
import { isPiasters, isUniqueViolation, isUuid, optionalText, readBody } from './body.ts';
import { costEvents } from './ledger.ts';
import { can } from '../shared/permissions.ts';
import { normalizeText } from '../shared/products.ts';
import {
  cairoToday,
  isDayText,
  PAYMENT_NOTE_MAX,
  SUPPLIER_AREA_MAX,
  SUPPLIER_NAME_MAX,
  SUPPLIER_NOTES_MAX,
  SUPPLIER_PHONE_MAX,
  type Supplier,
  type SupplierDetail,
  type SupplierOption,
  type SupplierPayment,
} from '../shared/purchasing.ts';

const notFound = (c: Context) => fail(c, 404, 'not_found', 'المورّد ده مش موجود.');
const badBody = (c: Context) => fail(c, 400, 'invalid_body', 'البيانات مش مظبوطة.');
const sameName = (c: Context, name: string) => fail(c, 409, 'supplier_exists', `فيه مورّد متسجل باسم "${name}" قبل كده.`);

/** Same name after normalising (owner decision 12), or undefined. */
async function supplierNamed(db: Db, name: string, exceptId?: string) {
  const target = normalizeText(name);
  const rows = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);
  return rows.find((r) => r.id !== exceptId && normalizeText(r.name) === target);
}

type Fields = { name?: string; area?: string | null; phone?: string | null; notes?: string | null };

/** Reads the supplier fields that are present; an Arabic message when one isn't valid. */
function readFields(body: Record<string, unknown>, allowDetails: boolean): Fields | string {
  const fields: Fields = {};
  if (body.name !== undefined) {
    const name = optionalText(body.name, SUPPLIER_NAME_MAX);
    if (!name || name === 'invalid') return `اكتب اسم المورّد (لحد ${SUPPLIER_NAME_MAX} حرف).`;
    fields.name = name;
  }
  if (!allowDetails) return fields;
  const limits = { area: [SUPPLIER_AREA_MAX, 'المنطقة'], phone: [SUPPLIER_PHONE_MAX, 'التليفون'], notes: [SUPPLIER_NOTES_MAX, 'الملاحظات'] } as const;
  for (const key of ['area', 'phone', 'notes'] as const) {
    if (body[key] === undefined) continue;
    const value = optionalText(body[key], limits[key][0]);
    if (value === 'invalid') return `${limits[key][1]} لحد ${limits[key][0]} حرف.`;
    fields[key] = value;
  }
  return fields;
}

export function supplierRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  async function loadSuppliers(ids?: string[]): Promise<Supplier[]> {
    const rows = await db
      .select({ id: suppliers.id, name: suppliers.name, area: suppliers.area, phone: suppliers.phone, notes: suppliers.notes, active: suppliers.active })
      .from(suppliers)
      .where(ids ? inArray(suppliers.id, ids) : undefined)
      .orderBy(desc(suppliers.active), asc(suppliers.name));
    const bought = await db
      .select({ supplierId: purchases.supplierId, n: count(), last: max(purchases.purchasedOn) })
      .from(purchases)
      .where(isNull(purchases.cancelledAt))
      .groupBy(purchases.supplierId);
    const stats = new Map(bought.map((b) => [b.supplierId, b]));

    // Balance = Σ totals of purchases not cancelled − Σ paid when buying (cancelled purchases too: that money was
    // paid and stays a credit, item 12) − Σ payments. Overdue: something owed and a rest past its due day.
    const today = cairoToday();
    const money = await db
      .select({
        supplierId: purchases.supplierId,
        owed: sql<string>`coalesce(sum(case when ${purchases.cancelledAt} is null then ${purchases.total} else 0 end), 0)::bigint`,
        paid: sql<string>`coalesce(sum(${purchases.paidNow}), 0)::bigint`,
        pastDue: sql<boolean>`coalesce(bool_or(${purchases.cancelledAt} is null and ${purchases.dueOn} < ${today} and ${purchases.paidNow} < ${purchases.total}), false)`,
      })
      .from(purchases)
      .groupBy(purchases.supplierId);
    const paidLater = await db
      .select({ supplierId: supplierPayments.supplierId, total: sql<string>`coalesce(sum(${supplierPayments.amount}), 0)::bigint` })
      .from(supplierPayments)
      .groupBy(supplierPayments.supplierId);
    const balances = new Map<string, { balance: number; pastDue: boolean }>();
    for (const m of money) if (m.supplierId) balances.set(m.supplierId, { balance: Number(m.owed) - Number(m.paid), pastDue: m.pastDue });
    for (const p of paidLater) {
      const b = balances.get(p.supplierId) ?? { balance: 0, pastDue: false };
      balances.set(p.supplierId, { ...b, balance: b.balance - Number(p.total) });
    }

    return rows.map((r) => {
      const b = balances.get(r.id) ?? { balance: 0, pastDue: false };
      return { ...r, purchaseCount: stats.get(r.id)?.n ?? 0, lastPurchaseOn: stats.get(r.id)?.last ?? null, balance: b.balance, overdue: b.balance > 0 && b.pastDue };
    });
  }

  async function loadPayments(supplierId: string, id?: string): Promise<SupplierPayment[]> {
    const rows = await db
      .select({
        id: supplierPayments.id,
        amount: supplierPayments.amount,
        paidOn: supplierPayments.paidOn,
        paidFrom: supplierPayments.paidFrom,
        note: supplierPayments.note,
        createdByName: users.displayName,
        createdAt: supplierPayments.createdAt,
      })
      .from(supplierPayments)
      .innerJoin(users, eq(users.id, supplierPayments.createdBy))
      .where(id ? and(eq(supplierPayments.supplierId, supplierId), eq(supplierPayments.id, id)) : eq(supplierPayments.supplierId, supplierId))
      .orderBy(desc(supplierPayments.paidOn), desc(supplierPayments.createdAt));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  // Owner: every supplier with details. Anyone who may purchase: the active ones to pick from.
  app.get('/', async (c) => {
    const user = c.get('user');
    if (user.role === 'owner') return c.json({ suppliers: await loadSuppliers() });
    if (!can(user, 'purchase')) return fail(c, 403, 'forbidden', 'مش مسموحلك تعمل ده. كلّم صاحب المحل.');
    const rows: SupplierOption[] = await db
      .select({ id: suppliers.id, name: suppliers.name, area: suppliers.area })
      .from(suppliers)
      .where(eq(suppliers.active, true))
      .orderBy(asc(suppliers.name));
    return c.json({ suppliers: rows });
  });

  // New supplier. Owner: with area, phone and notes. Anyone who may purchase: by name (from the purchase screen).
  app.post('/', async (c) => {
    const user = c.get('user');
    const owner = user.role === 'owner';
    if (!can(user, 'purchase')) return fail(c, 403, 'forbidden', 'مش مسموحلك تعمل ده. كلّم صاحب المحل.');
    const body = await readBody(c);
    if (!body) return badBody(c);
    const fields = readFields({ ...body, name: body.name ?? '' }, owner);
    if (typeof fields === 'string') return fail(c, 400, 'invalid_supplier', fields);
    const name = fields.name!;
    const existing = await supplierNamed(db, name);
    if (existing) return sameName(c, existing.name);
    let id: string;
    try {
      [{ id }] = (await db.insert(suppliers).values({ ...fields, name }).returning({ id: suppliers.id })) as [{ id: string }];
    } catch (e) {
      if (isUniqueViolation(e)) return sameName(c, name);
      throw e;
    }
    const [created] = await loadSuppliers([id]);
    const supplier: Supplier | SupplierOption = owner ? created! : { id, name: created!.name, area: created!.area };
    return c.json({ supplier }, 201);
  });

  // Owner: edit, deactivate (hidden from new purchases, history kept) or reactivate.
  app.patch('/:id', requireOwner, async (c) => {
    const id = c.req.param('id');
    if (!isUuid(id)) return notFound(c);
    const [current] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, id));
    if (!current) return notFound(c);
    const body = await readBody(c);
    if (!body) return badBody(c);
    const fields = readFields(body, true);
    if (typeof fields === 'string') return fail(c, 400, 'invalid_supplier', fields);
    const changes: Partial<typeof suppliers.$inferInsert> = { ...fields };
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') return badBody(c);
      changes.active = body.active;
    }
    if (fields.name) {
      const existing = await supplierNamed(db, fields.name, id);
      if (existing) return sameName(c, existing.name);
    }
    if (Object.keys(changes).length > 0) {
      try {
        await db.update(suppliers).set(changes).where(eq(suppliers.id, id));
      } catch (e) {
        if (isUniqueViolation(e)) return sameName(c, fields.name ?? '');
        throw e;
      }
    }
    return c.json({ supplier: (await loadSuppliers([id]))[0] });
  });

  // Owner: one supplier's page — counts, this month, last purchase, products with prices, purchases.
  app.get('/:id', requireOwner, async (c) => {
    const id = c.req.param('id');
    if (!isUuid(id)) return notFound(c);
    const [supplier] = await loadSuppliers([id]);
    if (!supplier) return notFound(c);

    const [month] = await db
      .select({ total: sql<number>`coalesce(sum(${purchases.total}), 0)::int` })
      .from(purchases)
      .where(
        and(
          eq(purchases.supplierId, id),
          isNull(purchases.cancelledAt),
          // The month of the purchase's date, not of when it was entered (owner review 2026-12-23).
          sql`date_trunc('month', ${purchases.purchasedOn}) = date_trunc('month', (now() at time zone 'Africa/Cairo')::date)`,
        ),
      );

    const list = await db
      .select({
        id: purchases.id,
        number: purchases.number,
        purchasedOn: purchases.purchasedOn,
        total: purchases.total,
        paidNow: purchases.paidNow,
        dueOn: purchases.dueOn,
        paidFrom: purchases.paidFrom,
        cancelledAt: purchases.cancelledAt,
      })
      .from(purchases)
      .where(eq(purchases.supplierId, id))
      .orderBy(desc(purchases.purchasedOn), desc(purchases.number));
    const lines = list.length
      ? await db
          .select({ purchaseId: purchaseLines.purchaseId, name: products.name, qty: purchaseLines.qty })
          .from(purchaseLines)
          .innerJoin(products, eq(products.id, purchaseLines.productId))
          .where(inArray(purchaseLines.purchaseId, list.map((p) => p.id)))
          .orderBy(asc(products.name))
      : [];
    const purchaseList: SupplierDetail['purchases'] = list.map((p) => {
      const own = lines.filter((l) => l.purchaseId === p.id).map(({ name, qty }) => ({ name, qty }));
      const { cancelledAt, ...rest } = p;
      return { ...rest, pieces: own.reduce((n, l) => n + l.qty, 0), lines: own, cancelled: cancelledAt !== null };
    });
    const last = list.find((p) => p.cancelledAt === null);

    // Products we have a cost for from this supplier (a purchase that wasn't cancelled, or an old opening row).
    const fromPurchases = await db
      .selectDistinct({ productId: purchaseLines.productId })
      .from(purchaseLines)
      .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
      .where(eq(purchases.supplierId, id));
    const fromOpening = await db
      .selectDistinct({ productId: priceHistory.productId })
      .from(priceHistory)
      .where(and(eq(priceHistory.supplierId, id), eq(priceHistory.kind, 'cost'), eq(priceHistory.source, 'opening')));
    const productIds = [...new Set([...fromPurchases, ...fromOpening].map((t) => t.productId))];
    const events = await costEvents(db, productIds);
    const names = productIds.length
      ? await db.select({ id: products.id, name: products.name, altName: products.altName }).from(products).where(inArray(products.id, productIds))
      : [];
    const productList: SupplierDetail['products'] = [];
    for (const p of names.sort((a, b) => a.name.localeCompare(b.name))) {
      const all = events.get(p.id) ?? [];
      const mine = all.filter((e) => e.supplierId === id);
      const latest = mine[mine.length - 1];
      if (!latest) continue; // only a cancelled purchase
      let since = latest;
      for (let i = mine.length - 1; i >= 0 && mine[i]!.price === latest.price; i--) since = mine[i]!;
      const others = new Map<string, (typeof all)[number]>();
      for (const e of all) if (e.supplierId && e.supplierId !== id) others.set(e.supplierId, e);
      const cheapest = [...others.values()].sort((a, b) => a.price - b.price)[0];
      productList.push({
        productId: p.id,
        name: p.name,
        altName: p.altName,
        price: latest.price,
        at: latest.on,
        source: latest.source,
        purchaseId: latest.purchaseId,
        purchaseNumber: latest.purchaseNumber,
        sameSince: since.on,
        other: cheapest ? { supplierName: cheapest.supplierName!, price: cheapest.price, at: cheapest.on, source: cheapest.source } : null,
      });
    }

    const detail: SupplierDetail = {
      supplier,
      monthTotal: month?.total ?? 0,
      lastPurchase: last ? { id: last.id, number: last.number, purchasedOn: last.purchasedOn } : null,
      products: productList,
      purchases: purchaseList,
      payments: await loadPayments(id),
    };
    return c.json(detail);
  });

  // Owner: "دفعنا له" — money paid later, against the supplier's balance. The id is made on the device, so the
  // same payment sent twice is saved once. Day: missing = today (Cairo), never the future; a past day is always
  // "من برا الدرج" (like past-dated purchases: it was never paid from today's drawer). Paying more than is
  // owed is allowed: the rest becomes a credit with the supplier.
  app.post('/:id/payments', requireOwner, async (c) => {
    const user = c.get('user');
    const supplierId = c.req.param('id');
    if (!isUuid(supplierId)) return notFound(c);
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplierId));
    if (!supplier) return notFound(c);
    const body = await readBody(c);
    if (!body || !isUuid(body.id)) return badBody(c);
    const id = body.id;

    const [saved] = await db.select({ supplierId: supplierPayments.supplierId }).from(supplierPayments).where(eq(supplierPayments.id, id));
    if (saved) {
      if (saved.supplierId !== supplierId) return fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح الصفحة تاني وجرّب.');
      return c.json({ payment: (await loadPayments(supplierId, id))[0], supplier: (await loadSuppliers([supplierId]))[0], repeated: true });
    }

    if (!isPiasters(body.amount) || body.amount <= 0) return fail(c, 400, 'invalid_amount', 'اكتب دفعنا كام (أكبر من صفر).');
    const amount = body.amount;
    const today = cairoToday();
    if (body.paidOn !== undefined && body.paidOn !== null && !isDayText(body.paidOn)) return fail(c, 400, 'invalid_date', 'التاريخ مش مظبوط. اختار اليوم من التقويم.');
    const paidOn = (body.paidOn as string | null | undefined) ?? today;
    if (paidOn > today) return fail(c, 400, 'future_date', 'التاريخ ده لسه مجاش. اختار النهارده أو يوم فات.');
    if (paidOn === today && body.paidFrom !== 'drawer' && body.paidFrom !== 'outside') return fail(c, 400, 'missing_paid_from', 'اختار الفلوس اتدفعت منين.');
    const paidFrom = paidOn < today ? 'outside' : (body.paidFrom as 'drawer' | 'outside');
    const note = optionalText(body.note, PAYMENT_NOTE_MAX);
    if (note === 'invalid') return fail(c, 400, 'invalid_note', `الملاحظة لحد ${PAYMENT_NOTE_MAX} حرف.`);

    const [inserted] = await db.insert(supplierPayments).values({ id, supplierId, amount, paidOn, paidFrom, note, createdBy: user.id }).onConflictDoNothing().returning({ id: supplierPayments.id });
    const [payment] = await loadPayments(supplierId, id);
    if (!payment) return fail(c, 409, 'id_taken', 'حصلت مشكلة. افتح الصفحة تاني وجرّب.'); // the id was used for another supplier a moment ago
    return c.json({ payment, supplier: (await loadSuppliers([supplierId]))[0], repeated: !inserted }, inserted ? 201 : 200);
  });

  return app;
}
