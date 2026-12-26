// mockups/stock-count.html and stock-count-review.html — the stock count (block 05, decisions 13–18). One open count,
// shared on the server: whoever may count types the number on the shelf for any products (the first one starts the
// count); the system number is shown (17) and kept per line when it was counted, so selling meanwhile doesn't move
// the difference (13). A difference needs a reason. Nothing changes until the owner confirms on the review page (15);
// the owner may also cancel the open count (kept). The review page warns about an offline sale made before a product
// was counted that arrived after it (14). A saved count (/stock-count/<id>) shows the same page read-only.
// Counts need the net (not in App's worksOffline). Users who may see costs also see the difference at cost.
import { useEffect, useRef, useState } from 'react';
import { formatMoney } from '../../shared/money.ts';
import type { Me } from '../../shared/permissions.ts';
import { pieces, productCount } from '../../shared/plural.ts';
import { matchesSearch, thumbText, type Product } from '../../shared/products.ts';
import { saleNumber } from '../../shared/stock.ts';
import { COUNT_OTHER_REASON, COUNT_REASON_MAX, COUNT_REASONS, countNumber, type CountLineView, type CountSaved, type CountView } from '../../shared/stock-counts.ts';
import { api, ApiError } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { count as piecesCount, dayMonth, errorText, NoticeBox, timeWhen, useLoadOnReturn, type Notice } from '../ui.tsx';
import { Camera } from './Scan.tsx';

/** "−1", "+2", "0" (always left to right). */
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** The difference as a badge: مظبوط / ناقص قطعة واحدة / زيادة قطعتين. */
function DiffBadge({ difference }: { difference: number }) {
  if (difference === 0) return <span className="badge b-ok"><Icon name="check" size={14} />مظبوط</span>;
  return <span className="badge b-low">{difference < 0 ? `ناقص ${pieces(-difference)}` : `زيادة ${pieces(difference)}`}</span>;
}

/** A difference at cost: "عجز 120 ج.م." / "زيادة 40 ج.م.". */
const costText = (value: number) => (value < 0 ? `عجز ${formatMoney(-value)}` : value > 0 ? `زيادة ${formatMoney(value)}` : formatMoney(0));

export function StockCount({ me }: { me: Me }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [count, setCount] = useState<CountView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [camera, setCamera] = useState(false);

  const load = () =>
    Promise.all([api<{ products: Product[] }>('/api/products'), api<{ count: CountView | null }>('/api/stock-counts/open')]).then(
      ([p, c]) => {
        setProducts(p.products);
        setCount(c.count);
        setLoadError(null);
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  useLoadOnReturn(load);

  const lines = new Map((count?.lines ?? []).map((l) => [l.productId, l]));
  const counted = count?.lines.length ?? 0;
  const differ = (count?.lines ?? []).filter((l) => l.difference !== 0);
  const total = products?.length ?? 0;
  const shown = (products ?? []).filter((p) => matchesSearch(p, query));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>الجرد</h1>
          <p>اعدّ اللي على الرف واكتب العدد الحقيقي</p>
        </div>
        {products && (
          <div className="actions">
            <span className="badge b-ok" style={{ fontSize: 14, padding: '6px 14px' }}>اتعدّ {counted} من {total}</span>
          </div>
        )}
      </div>
      {loadError && <NoticeBox notice={{ kind: 'bad', text: loadError }} />}
      {products && (
        <div className="split">
          <div className="stack">
            <form className="searchbar" role="search" onSubmit={(e) => e.preventDefault()}>
              <label className="with-icon">
                <span className="sr-only">دوّر على منتج</span>
                <Icon name="search" />
                <input className="input" placeholder="دوّر باسم المنتج أو امسح الباركود" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <button type="button" className="icon-btn dark" aria-label="امسح باركود" aria-pressed={camera} onClick={() => setCamera((on) => !on)}>
                <Icon name="barcode" />
              </button>
            </form>
            {camera && (
              <Camera
                active
                code={null}
                onCode={(code) => {
                  setCamera(false);
                  setQuery(code);
                }}
              />
            )}
            {shown.length === 0 && <div className="empty">مفيش منتج بالاسم ده. اتأكد من الاسم أو امسح الباركود.</div>}
            {shown.map((p) => (
              <CountCard key={p.id} product={p} line={lines.get(p.id)} onCount={setCount} />
            ))}
          </div>

          <aside className="stack">
            <section className="card">
              <h2 style={{ marginBottom: 8 }}>ملخص الجرد</h2>
              {count && (
                <div className="kv">
                  <span className="k">الجرد</span>
                  <span className="v"><span className="ltr">{countNumber(count.number)}</span> · بدأه {count.createdByName}</span>
                </div>
              )}
              <div className="kv"><span className="k">منتجات اتعدّت</span><span className="v">{counted} من {total}</span></div>
              <div className="kv"><span className="k">مظبوطة</span><span className="v">{counted - differ.length}</span></div>
              <div className="kv"><span className="k">فيها فرق</span><span className="v" style={differ.length ? { color: '#7A5300' } : undefined}>{differ.length}</span></div>
              {count?.costValue !== undefined && <div className="kv"><span className="k">قيمة الفرق بالتكلفة</span><span className="v">{costText(count.costValue)}</span></div>}
              <div className="alert a-info" style={{ marginTop: 12 }}>
                <Icon name="info" size={18} />
                <span>
                  {count ? 'لسه مفيش حاجة اتغيّرت. ' : 'أول ما تكتب عدد أي منتج، الجرد بيبدأ. '}
                  {me.role === 'owner' ? 'هتراجع الفرق في الخطوة الجاية قبل ما يتسجّل.' : 'صاحب المحل هو اللي بيراجع الفرق ويأكده.'}
                </span>
              </div>
              {me.role === 'owner' &&
                (counted > 0 ? (
                  <a className="btn btn-primary btn-lg btn-block" style={{ marginTop: 14 }} href="/stock-count/review">مراجعة الجرد</a>
                ) : (
                  <button type="button" className="btn btn-primary btn-lg btn-block" style={{ marginTop: 14 }} disabled>مراجعة الجرد</button>
                ))}
              <p className="small muted" style={{ marginTop: 10 }}>المنتجات اللي ماتعدّتش مش هتتغيّر. ممكن تعدّ منتج واحد أو المحل كله ({productCount(total)}).</p>
            </section>
          </aside>
        </div>
      )}
    </>
  );
}

/** The reason as the form holds it: one of the list, or "سبب تاني" with typed text. */
function splitReason(reason: string | null | undefined): { pick: string; other: string } {
  if (!reason) return { pick: '', other: '' };
  return (COUNT_REASONS as readonly string[]).includes(reason) ? { pick: reason, other: '' } : { pick: COUNT_OTHER_REASON, other: reason };
}

/** One product: the system number, the counted number, the difference and its reason. Saves when the number is entered. */
function CountCard({ product, line, onCount }: { product: Product; line: CountLineView | undefined; onCount: (c: CountView) => void }) {
  const [typed, setTyped] = useState(line ? String(line.actualQty) : '');
  const [reason, setReason] = useState(() => splitReason(line?.reason));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // Someone else counted it meanwhile (or a reload): show the latest entry unless the field is being typed in.
  useEffect(() => {
    if (document.activeElement !== input.current) setTyped(line ? String(line.actualQty) : '');
    setReason(splitReason(line?.reason));
  }, [line?.actualQty, line?.enteredAt, line?.reason]);

  const recorded = line ? line.recordedQty : product.onHand;
  const n = typed.trim() === '' ? null : Number(typed);
  const valid = n !== null && Number.isInteger(n) && n >= 0;
  const difference = valid ? n - recorded : line ? line.difference : null;
  const reasonText = reason.pick === COUNT_OTHER_REASON ? reason.other.trim() : reason.pick;

  /** Saves in order (a number, then its reason), one request at a time. */
  function save(body: { actualQty?: number; reason: string | null }) {
    queue.current = queue.current.then(async () => {
      setBusy(true);
      setError(null);
      try {
        const r = await api<{ count: CountView }>('/api/stock-counts/open/lines', { method: 'PUT', body: { productId: product.id, ...body } });
        onCount(r.count);
      } catch (err) {
        setError(errorText(err));
      }
      setBusy(false);
    });
  }

  function commitNumber() {
    if (typed.trim() === '') return;
    if (!valid) return setError('اكتب العدد الفعلي (صفر أو أكتر).');
    if (line && line.actualQty === n) return;
    // A new number: the server takes the system number now. The reason goes along only when there is a difference.
    save({ actualQty: n, reason: n !== recorded ? reasonText || null : null });
  }

  function commitReason(next: { pick: string; other: string }) {
    setReason(next);
    const text = next.pick === COUNT_OTHER_REASON ? next.other.trim() : next.pick;
    // Queued after a number being saved; a reason alone keeps the number and its system number (decision 13).
    if (line || valid) save({ reason: text || null });
  }

  const differs = difference !== null && difference !== 0;
  return (
    <section className="card stack" style={differs ? { borderColor: '#E0A21B', boxShadow: '0 0 0 3px var(--sun-s)' } : undefined}>
      <div className="row">
        <span className="thumb">{thumbText(product.name)}</span>
        <div style={{ flex: 1 }}>
          <div className="bold">{product.name}</div>
          <div className="small muted">{[product.altName, product.category].filter(Boolean).join(' · ') || ' '}</div>
        </div>
        {difference === null ? <span className="badge b-info">لسه ماتعدّش</span> : <DiffBadge difference={difference} />}
      </div>
      <div className="grid g2">
        <div className="field">
          <span className="label">المسجّل في السيستم</span>
          <div className="input" style={{ background: 'var(--peach)', fontWeight: 700 }}>{recorded}</div>
        </div>
        <div className="field">
          <label htmlFor={`a-${product.id}`}>العدد الفعلي</label>
          <input
            ref={input}
            className={`input${difference === null ? '' : differs ? ' warn' : ' ok'}`}
            id={`a-${product.id}`}
            type="number"
            min={0}
            inputMode="numeric"
            style={{ fontWeight: 700 }}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={commitNumber}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitNumber();
              }
            }}
          />
        </div>
      </div>
      {differs && (
        <>
          <div className="field">
            <label htmlFor={`r-${product.id}`}>سبب الفرق</label>
            <select className={`select${reasonText ? '' : ' warn'}`} id={`r-${product.id}`} value={reason.pick} onChange={(e) => commitReason({ pick: e.target.value, other: reason.other })}>
              <option value="" disabled>اختار السبب</option>
              {[...COUNT_REASONS, COUNT_OTHER_REASON].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          {reason.pick === COUNT_OTHER_REASON && (
            <div className="field">
              <label htmlFor={`o-${product.id}`}>اكتب السبب</label>
              <input
                className="input"
                id={`o-${product.id}`}
                maxLength={COUNT_REASON_MAX}
                value={reason.other}
                onChange={(e) => setReason({ pick: COUNT_OTHER_REASON, other: e.target.value })}
                onBlur={() => commitReason(reason)}
              />
            </div>
          )}
        </>
      )}
      {line && (
        <div className="small muted">
          عدّها {line.enteredByName} · {timeWhen(line.enteredAt)}
          {line.recordedQty !== product.onHand && ` · في السيستم دلوقتي ${line.onHand}`}
          {busy && ' · بنحفظ…'}
        </div>
      )}
      {!line && busy && <div className="small muted">بنحفظ…</div>}
      {line && line.lateSales.length > 0 && <LateWarning line={line} />}
      {error && <NoticeBox notice={{ kind: 'bad', text: error }} />}
    </section>
  );
}

/** Decision 14: an offline sale made before this product was counted reached the server after it. */
function LateWarning({ line }: { line: CountLineView }) {
  return (
    <div className="alert a-warn">
      <Icon name="wifioff" size={18} />
      <span>
        {line.lateSales.map((s, i) => (
          <span key={s.saleId}>
            {i > 0 && '، '}
            البيعة <span className="ltr">{saleNumber(s.saleNumber)}</span> ({pieces(s.qty)}، {timeWhen(s.soldAt)})
          </span>
        ))}{' '}
        اتعملت قبل ما المنتج ده يتعدّ ووصلت للسيستم بعده، فممكن تكون اتخصمت مرتين. اعدّه تاني قبل ما تأكد.
      </span>
    </div>
  );
}

/** The open count's review (owner confirms or cancels), or a saved count read-only (id given). */
export function CountReview({ me, id }: { me: Me; id?: string }) {
  const [count, setCount] = useState<CountView | null | undefined>(undefined);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);

  const load = () =>
    api<{ count: CountView | null }>(id ? `/api/stock-counts/${id}` : '/api/stock-counts/open').then(
      (r) => setCount(r.count),
      (err: unknown) => setNotice({ kind: 'bad', text: errorText(err) }),
    );
  useLoadOnReturn(load);

  async function confirm() {
    if (!count) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<CountSaved>(`/api/stock-counts/${count.id}/confirm`, { method: 'POST', body: { version: count.version } });
      setCount(r.count);
      setJustConfirmed(true);
      window.history.replaceState(null, '', `/stock-count/${r.count.id}`);
      window.scrollTo(0, 0);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
      if (err instanceof ApiError && (err.code === 'changed' || err.code === 'cancelled')) void load();
    }
    setBusy(false);
  }

  async function cancel() {
    if (!count) return;
    if (!window.confirm(`تلغي الجرد ${countNumber(count.number)}؟ المخزون مش هيتغيّر، والجرد هيفضل متسجّل إنه اتلغى.`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<CountSaved>(`/api/stock-counts/${count.id}/cancel`, { method: 'POST' });
      setCount(r.count);
      window.history.replaceState(null, '', `/stock-count/${r.count.id}`);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  if (count === undefined) return notice ? <NoticeBox notice={notice} /> : null;
  if (count === null) {
    return (
      <>
        <div className="page-head"><div><h1>مراجعة الجرد</h1><p>مفيش جرد مفتوح دلوقتي</p></div></div>
        <div className="empty">ابدأ الجرد الأول: اعدّ المنتجات واكتب العدد الحقيقي. <a href="/stock-count">روح للجرد</a></div>
      </>
    );
  }

  const draft = count.status === 'draft';
  const differ = count.lines.filter((l) => l.difference !== 0);
  const same = count.lines.filter((l) => l.difference === 0);
  const noReason = differ.filter((l) => !l.reason);
  const loss = differ.some((l) => l.difference < 0);
  const late = count.lines.some((l) => l.lateSales.length > 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{draft ? 'مراجعة الجرد' : <>جرد <span className="ltr">{countNumber(count.number)}</span></>}</h1>
          <p>
            {draft
              ? 'اتأكد من الفرق قبل ما نسجّله'
              : count.status === 'confirmed'
                ? `اتأكد · ${count.confirmedByName} · ${dayMonth(count.confirmedAt!)}`
                : `اتلغى · ${count.cancelledByName} · ${dayMonth(count.cancelledAt!)}`}
          </p>
        </div>
        {!draft && (
          <div className="actions">
            <span className={`badge ${count.status === 'confirmed' ? 'b-ok' : 'b-out'}`}>{count.status === 'confirmed' ? 'اتأكد' : 'اتلغى'}</span>
          </div>
        )}
      </div>
      <div className="stack">
        {justConfirmed && (
          <div className="alert a-ok" role="status">
            <Icon name="check" size={18} />
            <span>
              تمام! المخزون اتعدّل. {differ.length > 0 && <a href="/alerts">الفرق هيظهر في التنبيهات</a>}
            </span>
          </div>
        )}
        {differ.map((l) => (
          <section className="card stack" key={l.id}>
            <div className="row">
              <span className="thumb lg">{thumbText(l.productName)}</span>
              <div style={{ flex: 1 }}>
                <div className="bold" style={{ fontSize: 18 }}>{l.productName}</div>
                <div className="small muted">{[l.category, l.unitCost !== undefined && `التكلفة ${formatMoney(l.unitCost)} للقطعة`].filter(Boolean).join(' · ')}</div>
              </div>
            </div>
            <div className="grid g3" style={{ textAlign: 'center' }}>
              <div className="card soft stat"><div className="label">المسجّل</div><div className="value">{l.recordedQty}</div></div>
              <div className="card soft stat"><div className="label">الفعلي</div><div className="value">{l.actualQty}</div></div>
              <div className="card sun stat"><div className="label">الفرق</div><div className="value ltr">{signed(l.difference)}</div></div>
            </div>
            <div>
              <div className="kv">
                <span className="k">السبب</span>
                <span className="v" style={l.reason ? undefined : { color: 'var(--bad)' }}>{l.reason ?? 'لسه مااتكتبش'}</span>
              </div>
              {l.costValue !== undefined && (
                <div className="kv"><span className="k">{l.difference < 0 ? 'قيمة العجز بالتكلفة' : 'قيمة الزيادة بالتكلفة'}</span><span className="v">{formatMoney(Math.abs(l.costValue))}</span></div>
              )}
              {draft && <div className="kv"><span className="k">المخزون بعد التعديل</span><span className="v">{piecesCount(l.onHand + l.difference)}</span></div>}
              <div className="kv"><span className="k">بواسطة</span><span className="v">{l.enteredByName} · {dayMonth(l.enteredAt)}</span></div>
            </div>
            {l.lateSales.length > 0 && <LateWarning line={l} />}
          </section>
        ))}

        {same.length > 0 && (
          <section className="card">
            {same.map((l) => (
              <div className="kv" key={l.id}>
                <span className="k">{l.productName}</span>
                <span className="badge b-ok">{l.recordedQty} = {l.actualQty} مظبوط</span>
              </div>
            ))}
          </section>
        )}
        {same
          .filter((l) => l.lateSales.length > 0)
          .map((l) => (
            <LateWarning key={`late-${l.id}`} line={l} />
          ))}

        {draft && (
          <>
            {noReason.length > 0 && (
              <div className="alert a-bad" role="alert">
                <Icon name="alert" size={18} />
                <span>ناقص سبب الفرق: {noReason.map((l) => l.productName).join('، ')}. <a href="/stock-count">ارجع للجرد واكتبه</a></span>
              </div>
            )}
            <div className="alert a-info">
              <Icon name="info" size={18} />
              <span>هنسجّل <b>حركة مخزون جديدة</b> فيها اسمك والسبب. البيع والشراء اللي فات مش هيتغيّر خالص.</span>
            </div>
            {loss && (
              <div className="alert a-warn">
                <Icon name="alert" size={18} />
                <span>العجز ده هيظهر في التنبيهات والتقرير الشهري لوحده، مش هيتخصم من مجمل الربح.</span>
              </div>
            )}
            {late && (
              <div className="alert a-warn">
                <Icon name="wifioff" size={18} />
                <span>فيه بيعات وصلت متأخر على منتجات اتعدّت (شوف فوق). الأحسن تعدّها تاني قبل ما تأكد.</span>
              </div>
            )}
            <NoticeBox notice={notice} />
            {me.role === 'owner' ? (
              <>
                <div className="grid g2">
                  <a className="btn btn-outline btn-lg" href="/stock-count">ارجع للجرد</a>
                  <button type="button" className="btn btn-primary btn-lg" disabled={busy || noReason.length > 0} onClick={() => void confirm()}>
                    {busy ? 'لحظة…' : 'أكّد تعديل المخزون'}
                  </button>
                </div>
                <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void cancel()}>
                  <Icon name="x" size={18} />
                  الغي الجرد ده
                </button>
              </>
            ) : (
              <>
                <div className="alert a-info"><Icon name="lock" size={18} /><span>صاحب المحل بس هو اللي يأكد الجرد.</span></div>
                <a className="btn btn-outline btn-lg btn-block" href="/stock-count">ارجع للجرد</a>
              </>
            )}
          </>
        )}
        {!draft && notice && <NoticeBox notice={notice} />}
        {!draft && count.costValue !== undefined && differ.length > 0 && (
          <section className="card">
            <div className="kv total"><span className="k">قيمة الفرق بالتكلفة</span><span className="v">{costText(count.costValue)}</span></div>
          </section>
        )}
      </div>
    </>
  );
}
