// Block 05: the operations log (decision 19; mockups/history.html). Sales, purchases (cancelled ones marked), returns
// and confirmed stock counts in one list, newest first, paged. Filters: type (chips with counts), operation number or
// product name, person and supplier (owner), month. Employees see only their own operations (the menu calls it
// "عملياتي") and never costs. Nothing here writes: an operation is never edited or deleted.
import { Hono } from 'hono';
import { asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from './db/client.ts';
import { products, productBarcodes, purchaseLines, returnLines, saleLines, stockCountLines, suppliers, users } from './db/schema.ts';
import { fail, type AppEnv } from './auth.ts';
import { hideCosts } from './costs.ts';
import { isUuid, isWhole } from './body.ts';
import { matchesSearch } from '../shared/products.ts';
import { HISTORY_PAGE, isHistoryKind, parseOperationNumber, type HistoryKind, type HistoryLine, type HistoryList, type HistoryRow } from '../shared/history.ts';

/** Every operation as one row. A past-dated purchase sorts at the end of its day (owner review 2026-12-23: its date counts). */
const OPS = sql`
  select 'sale' as kind, s.id, s.number, s.created_at as at, s.created_by as by_id, s.total, false as cancelled,
         null::uuid as supplier_id, null::uuid as sale_id, null::bigint as cost_value
    from sales s
  union all
  select 'purchase', p.id, p.number,
         least(p.created_at, ((p.purchased_on + 1)::timestamp at time zone 'Africa/Cairo') - interval '1 second'),
         p.created_by, p.total, p.cancelled_at is not null, p.supplier_id, null, null
    from purchases p
  union all
  select 'return', r.id, r.number, r.created_at, r.created_by, r.total, false, null, r.sale_id, null
    from returns r
  union all
  select 'count', c.id, c.number, c.confirmed_at, c.confirmed_by, null, false, null, null,
         (select coalesce(sum(m.qty_delta::bigint * m.unit_cost), 0) from stock_movements m
            join stock_count_lines l on l.id = m.source_id
           where l.count_id = c.id and m.type = 'adjustment')
    from stock_counts c where c.status = 'confirmed'`;

type OpRow = {
  kind: HistoryKind;
  id: string;
  number: number;
  at: string | Date;
  by_id: string;
  total: number | null;
  cancelled: boolean;
  supplier_id: string | null;
  sale_id: string | null;
  cost_value: string | null;
};

/** Operations (of any kind) that have one of these products. */
const hasProduct = (ids: string[]) => sql`(
  (ops.kind = 'sale' and exists (select 1 from sale_lines x where x.sale_id = ops.id and x.product_id in ${ids}))
  or (ops.kind = 'purchase' and exists (select 1 from purchase_lines x where x.purchase_id = ops.id and x.product_id in ${ids}))
  or (ops.kind = 'return' and exists (select 1 from return_lines x join sale_lines y on y.id = x.sale_line_id where x.return_id = ops.id and y.product_id in ${ids}))
  or (ops.kind = 'count' and exists (select 1 from stock_count_lines x where x.count_id = ops.id and x.product_id in ${ids} and x.actual_qty <> x.recorded_qty))
)`;

const where = (conditions: SQL[]) => (conditions.length ? sql`where ${sql.join(conditions, sql` and `)}` : sql``);

export function historyRoutes(db: Db) {
  const app = new Hono<AppEnv>();

  // ?kind=sale|purchase|return|count, ?q=<number or product>, ?by=<user id> (owner), ?supplier=<id> (owner), ?month=YYYY-MM, ?page=0…
  app.get('/', async (c) => {
    const user = c.get('user');
    const owner = user.role === 'owner';
    const kind = c.req.query('kind') || null;
    if (kind !== null && !isHistoryKind(kind)) return fail(c, 400, 'invalid_kind', 'نوع العملية مش مظبوط.');
    const by = c.req.query('by');
    const supplier = c.req.query('supplier');
    const month = c.req.query('month');
    const search = (c.req.query('q') ?? '').trim();
    const page = Number(c.req.query('page') ?? 0);
    if ((by !== undefined && !isUuid(by)) || (supplier !== undefined && !isUuid(supplier)) || (month !== undefined && !/^\d{4}-\d{2}$/.test(month)) || !isWhole(page, 0, 100_000)) {
      return fail(c, 400, 'invalid_filter', 'الفلتر مش مظبوط.');
    }

    // Who: employees see their own operations only; the owner may pick a person.
    const scope: SQL[] = [];
    if (!owner) scope.push(sql`ops.by_id = ${user.id}`);
    else if (by) scope.push(sql`ops.by_id = ${by}`);
    const filters: SQL[] = [...scope];
    if (owner && supplier) filters.push(sql`ops.kind = 'purchase' and ops.supplier_id = ${supplier}`);
    if (month) filters.push(sql`to_char(ops.at at time zone 'Africa/Cairo', 'YYYY-MM') = ${month}`);
    if (search) {
      const number = parseOperationNumber(search);
      const all = await db.select({ id: products.id, name: products.name, altName: products.altName, barcode: productBarcodes.barcode }).from(products).leftJoin(productBarcodes, eq(productBarcodes.productId, products.id));
      const ids = all.filter((p) => matchesSearch(p, search)).map((p) => p.id);
      const byNumber = number ? (number.kind ? sql`(ops.kind = ${number.kind} and ops.number = ${number.number})` : sql`ops.number = ${number.number}`) : null;
      const byProduct = ids.length ? hasProduct(ids) : null;
      filters.push(byNumber && byProduct ? sql`(${byNumber} or ${byProduct})` : (byNumber ?? byProduct ?? sql`false`));
    }

    const grouped = await db.execute<{ kind: HistoryKind; n: number }>(sql`with ops as (${OPS}) select ops.kind, count(*)::int as n from ops ${where(filters)} group by ops.kind`);
    const counts = { all: 0, sale: 0, purchase: 0, return: 0, count: 0 } as HistoryList['counts'];
    for (const g of grouped.rows) {
      counts[g.kind] = g.n;
      counts.all += g.n;
    }
    const listed = kind ? [...filters, sql`ops.kind = ${kind}`] : filters;
    const ops = (
      await db.execute<OpRow>(sql`with ops as (${OPS}) select ops.* from ops ${where(listed)} order by ops.at desc, ops.number desc limit ${HISTORY_PAGE} offset ${page * HISTORY_PAGE}`)
    ).rows;
    const months = (
      await db.execute<{ m: string }>(sql`with ops as (${OPS}) select distinct to_char(ops.at at time zone 'Africa/Cairo', 'YYYY-MM') as m from ops ${where(scope)} order by m desc`)
    ).rows.map((r) => r.m);

    const idsOf = (k: HistoryKind) => ops.filter((o) => o.kind === k).map((o) => o.id);
    const [saleRows, purchaseRows, returnRows, countRows] = await Promise.all([
      idsOf('sale').length
        ? db
            .select({ opId: saleLines.saleId, name: products.name, qty: saleLines.qty, flagged: sql<boolean>`${saleLines.belowListPrice} or ${saleLines.stockWentNegative}` })
            .from(saleLines)
            .innerJoin(products, eq(products.id, saleLines.productId))
            .where(inArray(saleLines.saleId, idsOf('sale')))
            .orderBy(asc(products.name))
        : [],
      idsOf('purchase').length
        ? db
            .select({ opId: purchaseLines.purchaseId, name: products.name, qty: purchaseLines.qty })
            .from(purchaseLines)
            .innerJoin(products, eq(products.id, purchaseLines.productId))
            .where(inArray(purchaseLines.purchaseId, idsOf('purchase')))
            .orderBy(asc(products.name))
        : [],
      idsOf('return').length
        ? db
            .select({ opId: returnLines.returnId, name: products.name, qty: returnLines.qty, resellable: returnLines.resellable })
            .from(returnLines)
            .innerJoin(saleLines, eq(saleLines.id, returnLines.saleLineId))
            .innerJoin(products, eq(products.id, saleLines.productId))
            .where(inArray(returnLines.returnId, idsOf('return')))
            .orderBy(asc(products.name))
        : [],
      idsOf('count').length
        ? db
            .select({ opId: stockCountLines.countId, name: products.name, qty: sql<number>`${stockCountLines.actualQty} - ${stockCountLines.recordedQty}`, reason: stockCountLines.reason })
            .from(stockCountLines)
            .innerJoin(products, eq(products.id, stockCountLines.productId))
            .where(sql`${inArray(stockCountLines.countId, idsOf('count'))} and ${stockCountLines.actualQty} <> ${stockCountLines.recordedQty}`)
            .orderBy(asc(products.name))
        : [],
    ]);

    const userIds = [...new Set(ops.map((o) => o.by_id))];
    const supplierIds = [...new Set(ops.map((o) => o.supplier_id).filter((x): x is string => x !== null))];
    const saleIds = [...new Set(ops.map((o) => o.sale_id).filter((x): x is string => x !== null))];
    const [names, supplierNames, saleNumbers, people, supplierList] = await Promise.all([
      userIds.length ? db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, userIds)) : [],
      supplierIds.length ? db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(inArray(suppliers.id, supplierIds)) : [],
      saleIds.length ? db.execute<{ id: string; number: number }>(sql`select id, number from sales where id in ${saleIds}`).then((r) => r.rows) : [],
      owner ? db.select({ id: users.id, name: users.displayName }).from(users).orderBy(asc(users.role), asc(users.displayName)) : [],
      owner ? db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).orderBy(asc(suppliers.name)) : [],
    ]);
    const nameOf = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? null;

    const rows: HistoryRow[] = ops.map((o) => {
      let lines: HistoryLine[];
      let pieces: number;
      let flagged = false;
      if (o.kind === 'sale') {
        const own = saleRows.filter((l) => l.opId === o.id);
        lines = own.map((l) => ({ name: l.name, qty: l.qty }));
        pieces = -own.reduce((n, l) => n + l.qty, 0);
        flagged = own.some((l) => l.flagged);
      } else if (o.kind === 'purchase') {
        lines = purchaseRows.filter((l) => l.opId === o.id).map((l) => ({ name: l.name, qty: l.qty }));
        pieces = lines.reduce((n, l) => n + l.qty, 0);
      } else if (o.kind === 'return') {
        const own = returnRows.filter((l) => l.opId === o.id);
        lines = own.map((l) => ({ name: l.name, qty: l.qty, damaged: !l.resellable }));
        pieces = own.filter((l) => l.resellable).reduce((n, l) => n + l.qty, 0);
      } else {
        lines = countRows.filter((l) => l.opId === o.id).map((l) => ({ name: l.name, qty: l.qty, reason: l.reason }));
        pieces = lines.reduce((n, l) => n + l.qty, 0);
      }
      const row: HistoryRow = {
        kind: o.kind,
        id: o.id,
        number: o.number,
        at: new Date(o.at).toISOString(),
        byName: nameOf(names, o.by_id) ?? '',
        lines,
        pieces,
        total: o.total === null ? null : Number(o.total),
        cancelled: o.cancelled,
        flagged,
        supplierId: o.supplier_id,
        supplierName: nameOf(supplierNames, o.supplier_id),
        saleId: o.sale_id,
        saleNumber: saleNumbers.find((s) => s.id === o.sale_id)?.number ?? null,
        ...(o.kind === 'count' ? { costValue: Number(o.cost_value ?? 0) } : {}),
      };
      return hideCosts(user, row) as HistoryRow;
    });

    const list: HistoryList = { rows, total: kind ? counts[kind] : counts.all, counts, months, people, suppliers: supplierList };
    return c.json(list);
  });

  return app;
}

