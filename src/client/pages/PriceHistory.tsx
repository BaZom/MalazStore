// mockups/product-history.html — owner only. Selling-price changes (with reason), cost changes (purchases,
// cancels, old opening-stock rows), a small chart, supplier comparison, stock, and the "change selling price"
// form (kept as a draft on the device until saved). Prices are never overwritten: each change is a new row.
// Sold prices arrive with block 04.
import { useEffect, useState, type FormEvent } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { changeCount, pieces } from '../../shared/plural.ts';
import { OTHER_REASON, PRICE_REASONS, pricesProblem, thumbText, type PriceChange, type Product } from '../../shared/products.ts';
import { purchaseNumber } from '../../shared/stock.ts';
import type { Me } from '../../shared/permissions.ts';
import type { SupplierPrice } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { dayMonth, errorText, NoticeBox, priceWhen, StockBadge, supplierInitials, type Notice } from '../ui.tsx';

type Detail = { product: Product; history: PriceChange[]; supplierPrices?: SupplierPrice[] };

/** "جه منين" for a cost row: the purchase, the reason (cancel), or an old opening-stock row. */
function costSource(h: PriceChange) {
  if (h.purchase) {
    return (
      <>
        <a href={`/purchases/${h.purchase.id}`} className="ltr">{purchaseNumber(h.purchase.number)}</a> · {pieces(h.purchase.qty)}
        {h.purchase.cancelled && <> <span className="badge b-out">اتلغى</span></>}
      </>
    );
  }
  if (h.source === 'opening') return h.reason ?? 'رصيد افتتاحي';
  return h.reason ?? '—';
}

/** "+50 · +4%" against the row before; "أول سعر" for the first. */
function ChangeBadge({ price, before, upClass }: { price: number; before: number | undefined; upClass: string }) {
  if (before === undefined) return <span className="badge b-info">أول سعر</span>;
  const diff = price - before;
  if (diff === 0) return <span className="badge b-info">زي ما هو</span>;
  const percent = before > 0 ? Math.round((diff / before) * 100) : null;
  const sign = diff > 0 ? '+' : '−';
  return (
    <span className={`badge ${diff > 0 ? upClass : 'b-ok'}`}>
      <span className="ltr">{sign}{formatAmount(Math.abs(diff))}{percent !== null && ` · ${sign}${Math.abs(percent)}%`}</span>
    </span>
  );
}

export function PriceHistory({ me, id }: { me: Me; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => api<Detail>(`/api/products/${id}`).then(setDetail, (err: unknown) => setLoadError(errorText(err)));
  useEffect(() => {
    void load();
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const { product, history, supplierPrices = [] } = detail;
  const sell = history.filter((h) => h.kind === 'sell');
  const cost = history.filter((h) => h.kind === 'cost');
  const changes = Math.max(sell.length - 1, 0) + Math.max(cost.length - 1, 0);

  return (
    <>
      <div className="page-head">
        <div className="row" style={{ gap: 14 }}>
          <span className="thumb lg">{thumbText(product.name)}</span>
          <div>
            <h1>تاريخ أسعار {product.name}</h1>
            <p>سعر البيع وسعر الشراء، وكل تغيير بتاريخه وسببه</p>
          </div>
        </div>
      </div>
      <div className="split">
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h2>الأسعار على مدار الوقت</h2>
              <span className="badge b-info">{changes ? changeCount(changes) : 'مفيش تغييرات'}</span>
            </div>
            {sell.length ? <PriceChart sell={sell} cost={cost} /> : <div className="empty small">لسه مفيش أسعار متسجلة.</div>}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: 8 }}>سعر الشراء اتغير إمتى؟</h2>
            {cost.length === 0 ? (
              <div className="empty small">لسه مفيش سعر شراء متسجل. أول ما تسجّل شراء للمنتج ده هيظهر هنا.</div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead><tr><th>التاريخ</th><th className="n">السعر</th><th>من مين</th><th>جه منين</th><th className="n">التغيير</th></tr></thead>
                  <tbody>
                    {[...cost].reverse().map((h, i, rows) => (
                      <tr key={h.id}>
                        <td className="main">{dayMonth(h.purchase?.purchasedOn ?? h.createdAt)}</td>
                        <td className="n bold" data-label="السعر">{formatMoney(h.price)}</td>
                        <td data-label="من مين">{h.supplierId ? <a href={`/suppliers?id=${h.supplierId}`} className="rowlink">{h.supplierName}</a> : h.source === 'opening' ? 'مش فاكر' : '—'}</td>
                        <td data-label="جه منين">{costSource(h)}</td>
                        <td className="n" data-label="التغيير"><ChangeBadge price={h.price} before={rows[i + 1]?.price} upClass="b-out" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {product.lastCost != null && <p className="small muted" style={{ marginTop: 8 }}>متوسط التكلفة دلوقتي {formatAmount(product.avgCost ?? 0)}: متوسط سعر القطع اللي في المحل، وبيتحسب مع كل شراء.</p>}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: 8 }}>سعر البيع اتغير إمتى؟</h2>
            {sell.length === 0 ? (
              <div className="empty small">لسه مفيش تغيير في سعر البيع متسجل.</div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead><tr><th>التاريخ</th><th className="n">سعر البيع</th><th className="n">أقل سعر</th><th>مين غيّره</th><th>السبب</th><th className="n">التغيير</th></tr></thead>
                  <tbody>
                    {[...sell].reverse().map((h, i, rows) => (
                      <tr key={h.id}>
                        <td className="main">{dayMonth(h.createdAt)}</td>
                        <td className="n bold" data-label="سعر البيع">{formatMoney(h.price)}</td>
                        <td className="n" data-label="أقل سعر">{h.minPrice === null ? '—' : formatMoney(h.minPrice)}</td>
                        <td data-label="مين غيّره">{h.createdByName}</td>
                        <td data-label="السبب">{h.reason ?? '—'}</td>
                        <td className="n" data-label="التغيير"><ChangeBadge price={h.price} before={rows[i + 1]?.price} upClass="b-tomato" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>دلوقتي</h2>
            <div className="kv"><span className="k">سعر البيع</span><span className="v">{formatMoney(product.defaultPrice)}</span></div>
            <div className="kv"><span className="k">أقل سعر</span><span className="v">{formatMoney(product.minPrice)}</span></div>
            {product.lastCost != null && <Profit product={product} />}
            <div className="kv"><span className="k">في المحل</span><span className="v"><StockBadge onHand={product.onHand} /></span></div>
          </section>
          {supplierPrices.length > 0 && <CompareSuppliers prices={supplierPrices} />}
          <PriceForm me={me} product={product} onSaved={() => void load()} />
        </aside>
      </div>
    </>
  );
}

function Profit({ product }: { product: Product }) {
  const avg = product.avgCost ?? 0;
  const profit = product.defaultPrice - avg;
  const atMin = product.minPrice - avg;
  const pct = product.defaultPrice > 0 ? Math.round((profit / product.defaultPrice) * 100) : 0;
  return (
    <>
      <div className="kv"><span className="k">متوسط التكلفة</span><span className="v">{formatMoney(avg)}</span></div>
      <div className="kv"><span className="k">المكسب في القطعة</span><span className="v" style={{ color: profit > 0 ? 'var(--ok)' : 'var(--tomato-d)' }}>{formatMoney(profit)} · {pct}%</span></div>
      <div className="kv"><span className="k">لو اتباعت بأقل سعر</span><span className="v" style={atMin <= 0 ? { color: 'var(--tomato-d)' } : undefined}>{formatMoney(atMin)}</span></div>
    </>
  );
}

/** "قارن المورّدين": each supplier's latest price, cheapest marked. */
function CompareSuppliers({ prices }: { prices: SupplierPrice[] }) {
  const latest = prices[0]!;
  const sorted = [...prices].sort((a, b) => a.price - b.price);
  const cheapest = sorted[0]!;
  const many = prices.length > 1;
  return (
    <section className="card">
      <h2 style={{ marginBottom: 10 }}>قارن المورّدين</h2>
      <div className="stack tight">
        {sorted.map((p) => (
          <div className="prow" key={p.supplierId ?? 'none'}>
            <span className="avatar" style={{ width: 40, height: 40, fontSize: 13, background: many && p === cheapest ? 'var(--ok-s)' : 'var(--tomato-s)' }}>{p.supplierName ? supplierInitials(p.supplierName) : '؟'}</span>
            <span className="info">
              <span className="name">{p.supplierName ?? 'مش فاكر'}</span>
              <br />
              <span className="meta">{priceWhen(p)}</span>
            </span>
            <span className="end">
              <span className="price">{formatMoney(p.price)}</span>
              {many && p === cheapest && p.price < latest.price ? <span className="badge b-ok">الأرخص</span> : p === latest ? <span className="small muted">آخر شراء</span> : null}
            </span>
          </div>
        ))}
      </div>
      {many && cheapest.price < latest.price && cheapest.supplierName && (
        <div className="alert a-info" style={{ marginTop: 12 }}>
          <Icon name="info" size={18} />
          <span>آخر سعر من {cheapest.supplierName} كان أرخص بـ {formatAmount(latest.price - cheapest.price)}. اسأل عندهم الأول المرة الجاية.</span>
        </div>
      )}
    </section>
  );
}

type PriceDraft = { price: string; min: string; reason: string; otherReason: string };

const pricesNow = (defaultPrice: number, minPrice: number): PriceDraft => ({ price: formatAmount(defaultPrice), min: formatAmount(minPrice), reason: PRICE_REASONS[0], otherReason: '' });

function PriceForm({ me, product, onSaved }: { me: Me; product: Product; onSaved: () => void }) {
  const [form, setForm, clearForm] = useDraft(draftKey(`price:${product.id}`, me.id), () => pricesNow(product.defaultPrice, product.minPrice));
  const { price, min, reason, otherReason } = form;
  const set = (change: Partial<PriceDraft>) => setForm((f) => ({ ...f, ...change }));
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const defaultPrice = parsePounds(price);
    const minPrice = parsePounds(min);
    const problem = pricesProblem(defaultPrice, minPrice);
    if (problem) return setNotice({ kind: 'bad', text: problem });
    const why = reason === OTHER_REASON ? otherReason.trim() : reason;
    if (!why) return setNotice({ kind: 'bad', text: 'اكتب سبب التغيير.' });

    setBusy(true);
    setNotice(null);
    try {
      await api(`/api/products/${product.id}/price`, { method: 'POST', body: { defaultPrice, minPrice, reason: why } });
      setNotice({ kind: 'ok', text: 'السعر الجديد اتحفظ.' });
      clearForm(pricesNow(defaultPrice!, minPrice!)); // the new prices are now the form's starting point
      onSaved();
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  return (
    <form className="card stack tight" onSubmit={submit}>
      <h2>غيّر سعر البيع</h2>
      <div className="grid g2">
        <div className="field">
          <label htmlFor="np">سعر البيع الجديد</label>
          <div className="with-unit">
            <input className="input tnum" id="np" inputMode="decimal" value={price} onChange={(e) => set({ price: e.target.value })} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="nm">أقل سعر</label>
          <div className="with-unit">
            <input className="input tnum" id="nm" inputMode="decimal" value={min} onChange={(e) => set({ min: e.target.value })} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="why">ليه؟</label>
        <select className="select" id="why" value={reason} onChange={(e) => set({ reason: e.target.value })}>
          {[...PRICE_REASONS, OTHER_REASON].map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>
      {reason === OTHER_REASON && (
        <div className="field">
          <label htmlFor="why-other">اكتب السبب</label>
          <input className="input" id="why-other" value={otherReason} onChange={(e) => set({ otherReason: e.target.value })} autoFocus required />
        </div>
      )}
      <NoticeBox notice={notice} />
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>احفظ السعر الجديد</button>
      {(price !== formatAmount(product.defaultPrice) || min !== formatAmount(product.minPrice) || otherReason) && (
        <button
          className="btn btn-ghost btn-block"
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm('تمسح اللي كتبته وترجع للسعر الحالي؟')) clearForm();
          }}
        >
          امسح
        </button>
      )}
      <p className="small muted">السعر الجديد بيبدأ من دلوقتي. البيعات القديمة بتفضل بسعرها، والتغيير بيتسجل في الجدول.</p>
    </form>
  );
}

/** Selling price (solid), minimum price (dashed) and cost (dark) as steps over time, from the first price to today. Plain SVG. */
function PriceChart({ sell, cost }: { sell: PriceChange[]; cost: PriceChange[] }) {
  const W = 640, H = 262, left = 60, right = 620, top = 20, bottom = 220;
  const time = (r: PriceChange) => new Date(r.createdAt).getTime();
  const all = [...sell, ...cost];
  const start = Math.min(...all.map(time));
  const end = Math.max(Date.now(), ...all.map(time));
  const x = (t: number) => (end === start ? left : left + ((t - start) / (end - start)) * (right - left));

  // Y axis in whole pounds, with a "nice" step.
  const values = [...sell.flatMap((r) => [r.price, r.minPrice ?? r.price]), ...cost.map((r) => r.price)].map((p) => p / 100);
  const rawLo = Math.min(...values), rawHi = Math.max(...values);
  const span = Math.max(rawHi - rawLo, rawHi * 0.1, 1);
  const magnitude = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => span / s <= 5)!;
  const lo = Math.max(0, Math.floor((rawLo - step / 2) / step) * step);
  const hi = Math.ceil((rawHi + step / 2) / step) * step;
  const y = (pounds: number) => bottom - ((pounds - lo) / (hi - lo)) * (bottom - top);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);

  const steps = (rows: PriceChange[], value: (r: PriceChange) => number) =>
    rows.map((r, i) => `${i === 0 ? 'M' : 'H'}${x(time(r)).toFixed(1)} ${i === 0 ? '' : 'V'}${y(value(r) / 100).toFixed(1)}`).join(' ') + ` H${right}`;

  const fmt = (pounds: number) => formatAmount(Math.round(pounds * 100));
  const labels = (rows: PriceChange[], fill: string) =>
    rows.slice(1).map((r, i) => {
      const diff = (r.price - rows[i]!.price) / 100;
      if (!diff) return null;
      const at = x(time(r));
      const nearEnd = at > right - 70; // keep the label inside the chart
      return (
        <text key={r.id} fill={fill} x={nearEnd ? at - 8 : at + 8} y={y(r.price / 100) - 8} textAnchor={nearEnd ? 'end' : 'start'}>
          {diff > 0 ? '+' : '−'}{fmt(Math.abs(diff))}
        </text>
      );
    });
  const summary = [
    ...sell.map((r) => `سعر البيع ${dayMonth(r.createdAt)}: ${fmt(r.price / 100)}، أقل سعر ${r.minPrice === null ? '—' : fmt(r.minPrice / 100)}`),
    ...cost.map((r) => `سعر الشراء ${dayMonth(r.createdAt)}: ${fmt(r.price / 100)}`),
  ].join(' · ');

  return (
    <>
      <div dir="ltr" className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`رسم الأسعار: ${summary}`} style={{ fontFamily: 'var(--font)', fontSize: 14 }}>
          <g stroke="#EBDDD4" strokeWidth="1">
            {ticks.map((v, i) => (
              <line key={v} x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={i === 0 ? '#C9B6AC' : undefined} />
            ))}
          </g>
          <g fill="#6B5A6E" textAnchor="end">
            {ticks.map((v) => (
              <text key={v} x={left - 6} y={y(v) + 4}>{fmt(v)}</text>
            ))}
          </g>
          <g fill="#6B5A6E">
            <text x={left} y={H - 16} textAnchor="start">{dayMonth(new Date(start))}</text>
            {end !== start && <text x={right} y={H - 16} textAnchor="end">{dayMonth(new Date(end))}</text>}
          </g>
          {sell.length > 0 && <path d={steps(sell, (r) => r.minPrice ?? r.price)} stroke="#C8431F" strokeWidth="2" strokeDasharray="6 5" fill="none" opacity=".55" />}
          {sell.length > 0 && <path d={steps(sell, (r) => r.price)} stroke="#C8431F" strokeWidth="3.5" fill="none" strokeLinejoin="round" />}
          {cost.length > 0 && <path d={steps(cost, (r) => r.price)} stroke="#2B1A2F" strokeWidth="3.5" fill="none" strokeLinejoin="round" />}
          <g fontWeight="700">
            {labels(sell, '#A8351A')}
            {labels(cost, '#2B1A2F')}
          </g>
        </svg>
      </div>
      <div className="row" style={{ gap: 16, marginTop: 8, fontSize: 13 }}>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 20, height: 4, background: 'var(--tomato)', borderRadius: 2 }} />سعر البيع</span>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 20, height: 0, borderTop: '2px dashed var(--tomato)', opacity: 0.6 }} />أقل سعر</span>
        {cost.length > 0 && <span className="row" style={{ gap: 6 }}><span style={{ width: 20, height: 4, background: 'var(--aub)', borderRadius: 2 }} />سعر الشراء</span>}
      </div>
    </>
  );
}
