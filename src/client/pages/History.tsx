// mockups/history.html — the operations log (block 05 decision 19): sales, purchases (cancelled ones marked), returns
// and confirmed stock counts, newest first, paged. Filters as in the mockup: operation number or product, person and
// supplier (owner), month, and type chips with counts. Employees see their own operations ("عملياتي"), never costs.
// Each number opens its page where there is one: the sale, the purchase, the count; a return shows its sale's number.
// Needs the net (not in App's worksOffline).
import { useEffect, useState } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { operationCount } from '../../shared/plural.ts';
import { HISTORY_KINDS, HISTORY_LABELS, HISTORY_PAGE, type HistoryKind, type HistoryList, type HistoryRow } from '../../shared/history.ts';
import { returnNumber } from '../../shared/returns.ts';
import { countNumber } from '../../shared/stock-counts.ts';
import { purchaseNumber, saleNumber } from '../../shared/stock.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { dayMonth, errorText, NoticeBox } from '../ui.tsx';
import { RETURN_PATH } from '../nav.ts';

const BADGE: Record<HistoryKind, string> = { sale: 'b-tomato', purchase: 'b-ok', return: 'b-info', count: 'b-low' };
const monthFormat = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "2026-12" → "ديسمبر 2026". */
const monthText = (m: string) => monthFormat.format(new Date(`${m}-15T00:00:00Z`));
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

type Filters = { kind: HistoryKind | null; q: string; by: string; supplier: string; month: string; page: number };

export function History({ me }: { me: Me }) {
  const owner = me.role === 'owner';
  const [filters, setFilters] = useState<Filters>({ kind: null, q: '', by: '', supplier: '', month: '', page: 0 });
  const [typed, setTyped] = useState('');
  const [list, setList] = useState<HistoryList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<Filters>) => setFilters((f) => ({ ...f, page: 0, ...change }));

  // The search waits for a short pause in typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((f) => (f.q === typed.trim() ? f : { ...f, q: typed.trim(), page: 0 })), 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.kind) params.set('kind', filters.kind);
    if (filters.q) params.set('q', filters.q);
    if (filters.by) params.set('by', filters.by);
    if (filters.supplier) params.set('supplier', filters.supplier);
    if (filters.month) params.set('month', filters.month);
    if (filters.page) params.set('page', String(filters.page));
    let stale = false;
    api<HistoryList>(`/api/history?${params}`).then(
      (r) => {
        if (stale) return;
        setList(r);
        setError(null);
      },
      (err: unknown) => !stale && setError(errorText(err)),
    );
    return () => {
      stale = true;
    };
  }, [filters]);

  const pages = list ? Math.max(1, Math.ceil(list.total / HISTORY_PAGE)) : 1;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{owner ? 'سجل العمليات' : 'عملياتي'}</h1>
          <p>{owner ? 'كل حركة في المحل، من أول يوم' : 'كل اللي سجّلته في المحل، من أول يوم'}</p>
        </div>
        {can(me, 'return') && (
          <div className="actions">
            <a className="btn btn-outline btn-sm" href={RETURN_PATH}><Icon name="ret" size={18} />سجّل مرتجع</a>
          </div>
        )}
      </div>

      <div className="stack">
        <div className="row" style={{ alignItems: 'stretch' }}>
          <label className="with-icon" style={{ flex: '1 1 260px' }}>
            <span className="sr-only">دوّر في العمليات</span>
            <Icon name="search" />
            <input className="input" placeholder="دوّر برقم العملية أو اسم المنتج" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </label>
          {owner && list && (
            <label style={{ flex: '1 1 160px' }}>
              <span className="sr-only">الموظف</span>
              <select className="select" value={filters.by} onChange={(e) => set({ by: e.target.value })}>
                <option value="">كل الناس</option>
                {list.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {owner && list && (
            <label style={{ flex: '1 1 160px' }}>
              <span className="sr-only">المورّد</span>
              <select className="select" value={filters.supplier} onChange={(e) => set({ supplier: e.target.value })}>
                <option value="">كل المورّدين</option>
                {list.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {list && (
            <label style={{ flex: '1 1 160px' }}>
              <span className="sr-only">الفترة</span>
              <select className="select" value={filters.month} onChange={(e) => set({ month: e.target.value })}>
                <option value="">كل الشهور</option>
                {list.months.map((m) => <option key={m} value={m}>{monthText(m)}</option>)}
              </select>
            </label>
          )}
        </div>
        {list && (
          <div className="chips" role="group" aria-label="نوع العملية">
            <button type="button" className={`chip${filters.kind === null ? ' on' : ''}`} aria-pressed={filters.kind === null} onClick={() => set({ kind: null })}>
              الكل <span className="c">{list.counts.all}</span>
            </button>
            {HISTORY_KINDS.map((k) => (
              <button key={k} type="button" className={`chip${filters.kind === k ? ' on' : ''}`} aria-pressed={filters.kind === k} onClick={() => set({ kind: k })}>
                {HISTORY_LABELS[k]} <span className="c">{list.counts[k]}</span>
              </button>
            ))}
          </div>
        )}
        {error && <NoticeBox notice={{ kind: 'bad', text: error }} />}

        {list && (
          <section className="card" style={{ padding: '6px 18px' }}>
            {list.rows.length === 0 ? (
              <div className="empty" style={{ margin: '12px 0' }}>
                {list.counts.all === 0 && !filters.q && !filters.by && !filters.supplier && !filters.month ? 'لسه مفيش عمليات.' : 'مفيش عمليات بالفلتر ده.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead>
                    <tr><th>العملية</th><th>التاريخ</th><th>النوع</th><th>بواسطة</th><th>المنتجات</th><th className="n">القطع</th><th className="n">المبلغ</th></tr>
                  </thead>
                  <tbody>
                    {list.rows.map((r) => <Row key={`${r.kind}-${r.id}`} me={me} row={r} />)}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {list && list.total > HISTORY_PAGE && (
          <div className="row between">
            <button type="button" className="btn btn-outline btn-sm" disabled={filters.page === 0} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>الأحدث</button>
            <span className="small muted">صفحة {filters.page + 1} من {pages} · {operationCount(list.total)}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={filters.page + 1 >= pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>الأقدم</button>
          </div>
        )}
        <p className="small muted">العمليات مابتتمسحش ولا بتتعدل. لو في غلطة، بنسجّل عملية جديدة تصلّحها (مرتجع أو جرد).</p>
      </div>
    </>
  );
}

function Row({ me, row }: { me: Me; row: HistoryRow }) {
  const number =
    row.kind === 'sale' ? saleNumber(row.number) : row.kind === 'purchase' ? purchaseNumber(row.number) : row.kind === 'return' ? returnNumber(row.number) : countNumber(row.number);
  const href =
    row.kind === 'sale' && can(me, 'sell')
      ? `/sales/${row.id}`
      : row.kind === 'purchase' && can(me, 'purchase')
        ? `/purchases/${row.id}`
        : row.kind === 'count' && can(me, 'stockCount')
          ? `/stock-count/${row.id}`
          : null;
  return (
    <tr>
      <td className="main" style={{ justifyContent: 'flex-start' }}>
        {href ? <a className="rowlink ltr" href={href} style={{ whiteSpace: 'nowrap' }}>{number}</a> : <span className="bold ltr" style={{ whiteSpace: 'nowrap' }}>{number}</span>}
      </td>
      <td data-label="التاريخ"><span>{dayMonth(row.at)}</span></td>
      <td data-label="النوع">
        <span>
          <span className={`badge ${BADGE[row.kind]}`}>{HISTORY_LABELS[row.kind]}</span>
          {row.cancelled && <> <span className="badge b-out">اتلغى</span></>}
          {row.flagged && <> <span className="badge b-low">تنبيه</span></>}
        </span>
      </td>
      <td data-label="بواسطة"><span>{row.byName}</span></td>
      <td data-label="المنتجات"><span><Products row={row} /></span></td>
      <td data-label="القطع" className="n"><span><span className="ltr" style={row.cancelled ? { textDecoration: 'line-through' } : undefined}>{signed(row.pieces)}</span></span></td>
      <td data-label="المبلغ" className="n"><span><Amount row={row} /></span></td>
    </tr>
  );
}

function Products({ row }: { row: HistoryRow }) {
  if (row.kind === 'count') {
    return <>{row.lines.map((l) => `${l.name}${row.lines.length > 1 ? ` ${signed(l.qty)}` : ''}${l.reason ? ` · ${l.reason}` : ''}`).join('، ')}</>;
  }
  const names = row.lines.map((l) => `${l.name} × ${l.qty}${l.damaged ? ' (تالفة)' : ''}`).join(' · ');
  if (row.kind === 'return') {
    return (
      <>
        {names} · من البيعة <span className="ltr">{row.saleNumber !== null ? saleNumber(row.saleNumber) : ''}</span>
      </>
    );
  }
  if (row.kind === 'purchase') {
    return (
      <>
        {names}
        <br />
        <span className="small muted">{row.supplierName ? `من ${row.supplierName}` : 'المورّد: مش فاكر'}</span>
      </>
    );
  }
  return <>{names}</>;
}

function Amount({ row }: { row: HistoryRow }) {
  if (row.kind === 'count') {
    if (row.costValue === undefined) return <span className="muted">—</span>;
    return (
      <>
        {formatMoney(Math.abs(row.costValue))} <span className="small muted">{row.costValue < 0 ? 'عجز بالتكلفة' : row.costValue > 0 ? 'زيادة بالتكلفة' : 'بالتكلفة'}</span>
      </>
    );
  }
  const money = formatMoney(row.total ?? 0);
  if (row.kind === 'sale') return <>{money} <span className="small muted">كاش</span></>;
  if (row.kind === 'return') return <>{money} <span className="small muted">رجعت للزبون</span></>;
  return <span style={row.cancelled ? { textDecoration: 'line-through' } : undefined}>{money}</span>;
}
