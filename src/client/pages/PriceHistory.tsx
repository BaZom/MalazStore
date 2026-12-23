// mockups/product-history.html — owner only. Selling-price changes (with reason), cost changes (from
// purchases, block 03), a small chart, and the "change selling price" form. Prices are never overwritten:
// each change is a new row. Sold prices, supplier comparison and stock arrive with blocks 03–05.
import { useEffect, useState, type FormEvent } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { changeCount } from '../../shared/plural.ts';
import { OTHER_REASON, PRICE_REASONS, pricesProblem, thumbText, type PriceChange, type Product } from '../../shared/products.ts';
import { api } from '../api.ts';
import { dayMonth, errorText, NoticeBox, type Notice } from '../ui.tsx';

type Detail = { product: Product; history: PriceChange[] };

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

export function PriceHistory({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => api<Detail>(`/api/products/${id}`).then(setDetail, (err: unknown) => setLoadError(errorText(err)));
  useEffect(() => {
    void load();
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const { product, history } = detail;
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
              <h2>سعر البيع على مدار الوقت</h2>
              <span className="badge b-info">{changes ? changeCount(changes) : 'مفيش تغييرات'}</span>
            </div>
            {sell.length ? <SellChart rows={sell} /> : <div className="empty small">لسه مفيش أسعار متسجلة.</div>}
          </section>

          <section className="card">
            <h2 style={{ marginBottom: 8 }}>سعر الشراء اتغير إمتى؟</h2>
            {cost.length === 0 ? (
              <div className="empty small">لسه مفيش سعر شراء متسجل. أول ما تسجّل الرصيد الافتتاحي أو فاتورة شراء هيظهر هنا.</div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead><tr><th>التاريخ</th><th className="n">السعر</th><th>من مين</th><th className="n">التغيير</th></tr></thead>
                  <tbody>
                    {[...cost].reverse().map((h, i, rows) => (
                      <tr key={h.id}>
                        <td className="main">{dayMonth(h.createdAt)}</td>
                        <td className="n bold" data-label="السعر">{formatMoney(h.price)}</td>
                        <td data-label="من مين">{h.supplierName ?? '—'}</td>
                        <td className="n" data-label="التغيير"><ChangeBadge price={h.price} before={rows[i + 1]?.price} upClass="b-out" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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
            {product.lastCost != null && <div className="kv"><span className="k">متوسط التكلفة</span><span className="v">{formatMoney(product.avgCost ?? 0)}</span></div>}
          </section>
          <PriceForm product={product} onSaved={() => void load()} />
        </aside>
      </div>
    </>
  );
}

function PriceForm({ product, onSaved }: { product: Product; onSaved: () => void }) {
  const [price, setPrice] = useState(formatAmount(product.defaultPrice));
  const [min, setMin] = useState(formatAmount(product.minPrice));
  const [reason, setReason] = useState<string>(PRICE_REASONS[0]);
  const [otherReason, setOtherReason] = useState('');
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
      setOtherReason('');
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
            <input className="input tnum" id="np" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="nm">أقل سعر</label>
          <div className="with-unit">
            <input className="input tnum" id="nm" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor="why">ليه؟</label>
        <select className="select" id="why" value={reason} onChange={(e) => setReason(e.target.value)}>
          {[...PRICE_REASONS, OTHER_REASON].map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>
      {reason === OTHER_REASON && (
        <div className="field">
          <label htmlFor="why-other">اكتب السبب</label>
          <input className="input" id="why-other" value={otherReason} onChange={(e) => setOtherReason(e.target.value)} autoFocus required />
        </div>
      )}
      <NoticeBox notice={notice} />
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>احفظ السعر الجديد</button>
      <p className="small muted">السعر الجديد بيبدأ من دلوقتي. البيعات القديمة بتفضل بسعرها، والتغيير بيتسجل في الجدول.</p>
    </form>
  );
}

/** Selling price (solid) and minimum price (dashed) as steps over time, from the first price to today. Plain SVG. */
function SellChart({ rows }: { rows: PriceChange[] }) {
  const W = 640, H = 262, left = 60, right = 620, top = 20, bottom = 220;
  const times = rows.map((r) => new Date(r.createdAt).getTime());
  const start = times[0]!;
  const end = Math.max(Date.now(), times[times.length - 1]!);
  const x = (t: number) => (end === start ? left : left + ((t - start) / (end - start)) * (right - left));

  // Y axis in whole pounds, with a "nice" step.
  const values = rows.flatMap((r) => [r.price, r.minPrice ?? r.price]).map((p) => p / 100);
  const rawLo = Math.min(...values), rawHi = Math.max(...values);
  const span = Math.max(rawHi - rawLo, rawHi * 0.1, 1);
  const magnitude = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => span / s <= 5)!;
  const lo = Math.max(0, Math.floor((rawLo - step / 2) / step) * step);
  const hi = Math.ceil((rawHi + step / 2) / step) * step;
  const y = (pounds: number) => bottom - ((pounds - lo) / (hi - lo)) * (bottom - top);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);

  const steps = (value: (r: PriceChange) => number) =>
    rows.map((r, i) => `${i === 0 ? 'M' : 'H'}${x(times[i]!).toFixed(1)} ${i === 0 ? '' : 'V'}${y(value(r) / 100).toFixed(1)}`).join(' ') + ` H${right}`;
  const sellPath = steps((r) => r.price);
  const minPath = steps((r) => r.minPrice ?? r.price);

  const fmt = (pounds: number) => formatAmount(Math.round(pounds * 100));
  const summary = rows.map((r) => `${dayMonth(r.createdAt)}: ${fmt(r.price / 100)}، أقل سعر ${r.minPrice === null ? '—' : fmt(r.minPrice / 100)}`).join(' · ');

  return (
    <>
      <div dir="ltr" className="chart-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`رسم سعر البيع: ${summary}`} style={{ fontFamily: 'var(--font)', fontSize: 14 }}>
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
          <path d={minPath} stroke="#C8431F" strokeWidth="2" strokeDasharray="6 5" fill="none" opacity=".55" />
          <path d={sellPath} stroke="#C8431F" strokeWidth="3.5" fill="none" strokeLinejoin="round" />
          <g fontWeight="700" fill="#A8351A">
            {rows.slice(1).map((r, i) => {
              const diff = (r.price - rows[i]!.price) / 100;
              if (!diff) return null;
              const at = x(times[i + 1]!);
              const nearEnd = at > right - 70; // keep the label inside the chart
              return (
                <text key={r.id} x={nearEnd ? at - 8 : at + 8} y={y(r.price / 100) - 8} textAnchor={nearEnd ? 'end' : 'start'}>
                  {diff > 0 ? '+' : '−'}{fmt(Math.abs(diff))}
                </text>
              );
            })}
          </g>
        </svg>
      </div>
      <div className="row" style={{ gap: 16, marginTop: 8, fontSize: 13 }}>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 20, height: 4, background: 'var(--tomato)', borderRadius: 2 }} />سعر البيع</span>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 20, height: 0, borderTop: '2px dashed var(--tomato)', opacity: 0.6 }} />أقل سعر</span>
      </div>
    </>
  );
}
