// mockups/opening-stock.html — owner only, from the paper notebook (decisions 1–3): for each product the
// pieces in the shop, the last cost and where it came from ("مش فاكر" allowed). Saved together, once per
// product; a correction is allowed while the product has no purchase or sale yet. Not a purchase.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { productCount } from '../../shared/plural.ts';
import { matchesSearch, thumbText } from '../../shared/products.ts';
import { MAX_QTY } from '../../shared/stock.ts';
import type { OpeningRow, SupplierOption } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { count, dayMonth, errorText, NoticeBox, type Notice } from '../ui.tsx';
import { NewProductForm, SupplierForm } from './InlineForms.tsx';

type Edit = { qty: string; cost: string; supplierId: string; redo: boolean };

const blank: Edit = { qty: '0', cost: '', supplierId: '', redo: false };
const parseQty = (q: string) => (/^\d+$/.test(q.trim()) ? Number(q.trim()) : null);

export function OpeningStock() {
  const [rows, setRows] = useState<OpeningRow[] | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<'supplier' | 'product' | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<{ products: OpeningRow[] }>('/api/opening-stock').then(
      (r) => setRows(r.products),
      (err: unknown) => setLoadError(errorText(err)),
    );

  useEffect(() => {
    void load();
    api<{ suppliers: (SupplierOption & { active: boolean })[] }>('/api/suppliers').then(
      (r) => setSuppliers(r.suppliers.filter((s) => s.active)),
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  const editOf = (id: string) => edits[id] ?? blank;
  const change = (id: string, c: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? blank), ...c } }));

  const open = (rows ?? []).filter((r) => (!r.opening && !r.hasMovements) || edits[r.productId]?.redo);
  const done = (rows ?? []).filter((r) => r.opening && !edits[r.productId]?.redo);
  const blocked = (rows ?? []).filter((r) => !r.opening && r.hasMovements);
  const shown = open.filter((r) => matchesSearch({ name: r.name, altName: r.altName, barcodes: r.barcodes }, query));

  // What would be saved: rows with pieces or a cost typed, and corrections.
  const pending = open.filter((r) => {
    const e = editOf(r.productId);
    return e.redo || e.cost.trim() !== '' || (parseQty(e.qty) ?? 0) > 0;
  });
  const sum = pending.reduce(
    (s, r) => {
      const e = editOf(r.productId);
      const qty = parseQty(e.qty) ?? 0;
      return { pieces: s.pieces + qty, value: s.value + qty * (parsePounds(e.cost) ?? 0) };
    },
    { pieces: 0, value: 0 },
  );

  async function save() {
    setNotice(null);
    if (pending.length === 0) return setNotice({ kind: 'bad', text: 'اكتب الكمية وآخر سعر شراء لمنتج واحد على الأقل.' });
    const body = [];
    for (const r of pending) {
      const e = editOf(r.productId);
      const qty = parseQty(e.qty);
      const unitCost = e.cost.trim() ? parsePounds(e.cost) : null;
      if (qty === null || qty > MAX_QTY) return setNotice({ kind: 'bad', text: `اكتب كمية ${r.name} (رقم صحيح، صفر أو أكتر).` });
      if (unitCost === null) return setNotice({ kind: 'bad', text: `اكتب آخر سعر شراء لـ${r.name}.` });
      body.push({ productId: r.productId, qty, unitCost, supplierId: e.supplierId || null, redo: e.redo });
    }
    setBusy(true);
    try {
      const r = await api<{ saved: number }>('/api/opening-stock', { method: 'POST', body: { rows: body } });
      setEdits({});
      await load();
      setNotice({ kind: 'ok', text: r.saved ? `اتحفظ: ${productCount(r.saved)}.` : 'مفيش حاجة اتغيرت.' });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  function redo(r: OpeningRow) {
    if (!r.opening) return;
    change(r.productId, { qty: String(r.opening.qty), cost: formatAmount(r.opening.unitCost), supplierId: r.opening.supplierId ?? '', redo: true });
  }

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!rows) return null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الرصيد الافتتاحي</h1>
          <p>انقل اللي في الدفتر للسيستم مرة واحدة بس</p>
        </div>
      </div>
      <div className="split">
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h2>اللي موجود في المحل النهارده</h2>
              <span className="small muted">من الدفتر</span>
            </div>
            {open.length > 8 && (
              <label className="with-icon" style={{ marginBottom: 12 }}>
                <span className="sr-only">دوّر على منتج</span>
                <Icon name="search" />
                <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="دوّر باسم المنتج أو الباركود" />
              </label>
            )}
            {open.length === 0 ? (
              <div className="empty small">كل المنتجات ليها رصيد افتتاحي. منتج جديد من الدفتر؟ ضيفه تحت.</div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead>
                    <tr><th>المنتج</th><th>الكمية</th><th>آخر سعر شراء · اشتريناه منين؟</th><th className="n">الإجمالي</th></tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => {
                      const e = editOf(r.productId);
                      const qty = parseQty(e.qty) ?? 0;
                      const cost = parsePounds(e.cost) ?? 0;
                      return (
                        <tr key={r.productId}>
                          <td className="main">
                            <span className="cell-prod">
                              <span className="thumb">{thumbText(r.name)}</span>
                              <span>
                                {r.name}
                                {(r.altName || e.redo) && <br />}
                                {r.altName && <span className="small muted" style={{ fontWeight: 400 }}>{r.altName}</span>}
                                {e.redo && <span className="badge b-low" style={{ marginInlineStart: 6 }}>تصحيح</span>}
                              </span>
                            </span>
                          </td>
                          <td data-label="الكمية">
                            <span className="stepper">
                              <button type="button" aria-label="أقل" onClick={() => change(r.productId, { qty: String(Math.max(0, qty - 1)) })}><Icon name="minus" size={18} /></button>
                              <input type="number" min={0} inputMode="numeric" value={e.qty} onChange={(ev) => change(r.productId, { qty: ev.target.value })} aria-label={`كمية ${r.name}`} />
                              <button type="button" aria-label="أكتر" onClick={() => change(r.productId, { qty: String(qty + 1) })}><Icon name="plus" size={18} /></button>
                            </span>
                          </td>
                          <td data-label="آخر سعر · منين">
                            <span className="stack tight" style={{ width: 170, display: 'flex' }}>
                              <span className="with-unit" style={{ display: 'block' }}>
                                <input className="input" inputMode="decimal" value={e.cost} onChange={(ev) => change(r.productId, { cost: ev.target.value })} aria-label={`تكلفة قطعة ${r.name}`} />
                                <span className="unit">ج.م.</span>
                              </span>
                              <select className="select input" aria-label={`اشترينا ${r.name} منين؟`} style={{ minHeight: 44, paddingBlock: 6 }} value={e.supplierId} onChange={(ev) => change(r.productId, { supplierId: ev.target.value })}>
                                {suppliers.map((s) => (
                                  <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                                <option value="">مش فاكر</option>
                              </select>
                            </span>
                          </td>
                          <td className="n" data-label="الإجمالي">
                            {formatMoney(qty * cost)}
                            {e.redo && (
                              <>
                                <br />
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdits(({ [r.productId]: _, ...rest }) => rest)}>سيبه زي ما هو</button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn btn-outline btn-sm" type="button" onClick={() => setAdding('product')}><Icon name="plus" size={18} />ضيف منتج من الدفتر</button>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setAdding('supplier')}><Icon name="truck" size={18} />مورّد جديد</button>
            </div>
            {adding === 'product' && (
              <div style={{ marginTop: 12 }}>
                <NewProductForm
                  onCancel={() => setAdding(null)}
                  onSaved={() => {
                    setAdding(null);
                    void load();
                  }}
                />
              </div>
            )}
            {adding === 'supplier' && (
              <div style={{ marginTop: 12 }}>
                <SupplierForm
                  withArea
                  onCancel={() => setAdding(null)}
                  onSaved={(s) => {
                    setSuppliers((list) => [...list, s].sort((a, b) => a.name.localeCompare(b.name)));
                    setAdding(null);
                  }}
                />
              </div>
            )}
          </section>

          {done.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2>اتسجل قبل كده</h2>
                <span className="small muted">{productCount(done.length)}</span>
              </div>
              <div className="table-wrap">
                <table className="t rt">
                  <thead>
                    <tr><th>المنتج</th><th className="n">الكمية</th><th className="n">آخر سعر شراء</th><th>منين</th><th>إمتى</th><th></th></tr>
                  </thead>
                  <tbody>
                    {done.map((r) => (
                      <tr key={r.productId}>
                        <td className="main"><a className="rowlink" href={`/products/${r.productId}`}>{r.name}</a></td>
                        <td className="n" data-label="الكمية">{count(r.opening!.qty)}</td>
                        <td className="n" data-label="آخر سعر شراء">{formatMoney(r.opening!.unitCost)}</td>
                        <td data-label="منين">{r.opening!.supplierName ?? 'مش فاكر'}</td>
                        <td data-label="إمتى">{dayMonth(r.opening!.at)}</td>
                        <td>
                          {r.canRedo ? (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => redo(r)}><Icon name="edit" size={16} />صحّح</button>
                          ) : (
                            <span className="small muted">اتشرى أو اتباع بعده</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>التصحيح بيتسجل كتصحيح، والقديم بيفضل في السجل. بعد أول شراء أو بيعة للمنتج، الفرق بيتصلّح بالجرد.</p>
            </section>
          )}
        </div>

        <aside className="stack">
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>الملخص</h2>
            <div className="kv"><span className="k">عدد المنتجات</span><span className="v">{pending.length}</span></div>
            <div className="kv"><span className="k">عدد القطع</span><span className="v">{count(sum.pieces)}</span></div>
            <div className="kv total"><span className="k">قيمة البضاعة بالتكلفة</span><span className="v">{formatMoney(sum.value)}</span></div>
            <NoticeBox notice={notice} />
            <button className="btn btn-primary btn-block btn-lg" type="button" style={{ marginTop: 14 }} disabled={busy} onClick={() => void save()}>احفظ الرصيد الافتتاحي</button>
          </section>
          <div className="alert a-info">
            <Icon name="truck" size={18} />
            <span><b>اشتريناه منين؟</b> اكتب آخر مكان اشترينا منه كل منتج وبكام. ده بيبدأ تاريخ الأسعار والمورّدين لكل منتج، فلما السعر يتغير بعد كده هتشوف الفرق. <a href="/suppliers">المورّدين</a></span>
          </div>
          <div className="alert a-info">
            <Icon name="info" size={18} />
            <span>ده <b>رصيد افتتاحي</b> مش شراء: مش هيتحسب في المشتريات، بس التكلفة اللي هتكتبها هي اللي هنحسب بيها المكسب بعد كده.</span>
          </div>
          <div className="alert a-warn">
            <Icon name="alert" size={18} />
            <span>منتج كميته صفر بيتحفظ عادي لو كتبت آخر سعر شراء، عشان يفضل سعره ومورّده معروفين. المنتج اللي من غير كمية ولا سعر مش بيتحفظ.</span>
          </div>
          {blocked.length > 0 && (
            <div className="alert a-warn">
              <Icon name="alert" size={18} />
              <span>{blocked.map((r) => r.name).join('، ')}: اتشرى أو اتباع قبل الرصيد الافتتاحي، فمش هيظهر هنا. لو فيه فرق في الكمية، بيتصلّح بالجرد.</span>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
