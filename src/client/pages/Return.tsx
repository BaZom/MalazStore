// mockups/return.html — a return always starts from the original sale (block 05 decisions 1–12). Find the sale by
// scanning the receipt's Code 128 (S-0001), typing its number, or, without a receipt, by a product's recent sales.
// Then pieces per line (never more than is left to return), resellable or damaged per line, a reason, and the
// refund = what was paid. The money comes from the drawer (counts in today's close); when the drawer holds less than
// the refund the screen asks "الفلوس طلعت منين؟", and a day already closed takes "من برا الدرج" only. A sale older
// than 14 days gets a warning, not a block. After saving: the R-number, and a new sale for an exchange (decision 10).
// Returns need the net (BUILD_PLAN: not offline in v1). A sale still on this device must be sent first (decision 12).
// Users who may see costs also see the cost going back and the damaged loss.
import { useEffect, useState, type FormEvent } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { days, pieces } from '../../shared/plural.ts';
import { thumbText, type Product } from '../../shared/products.ts';
import { cairoToday } from '../../shared/purchasing.ts';
import {
  parseSaleNumber,
  RETURN_NOTE_MAX,
  RETURN_OTHER_REASON,
  RETURN_REASON_MAX,
  RETURN_REASONS,
  RETURN_WARN_DAYS,
  returnNumber,
  type RecentSale,
  type RefundFrom,
  type ReturnableSale,
  type ReturnSaved,
  type ReturnView,
} from '../../shared/returns.ts';
import { saleNumber } from '../../shared/stock.ts';
import { api, ApiError } from '../api.ts';
import { readQueued } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { count, errorText, newId, NoticeBox, timeWhen, type Notice } from '../ui.tsx';
import { ProductPicker } from './InlineForms.tsx';
import { Camera } from './Scan.tsx';

type Pick = { qty: number; resellable: boolean };

/** Whole Cairo days from the sale to today. */
function daysSince(iso: string): number {
  const from = Date.parse(`${cairoToday(new Date(iso))}T00:00:00Z`);
  const to = Date.parse(`${cairoToday()}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

export function ReturnPage() {
  const asked = new URLSearchParams(window.location.search).get('sale');
  const [sale, setSale] = useState<ReturnableSale | null>(null);
  const [saved, setSaved] = useState<ReturnView | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(false);
  const queued = asked ? readQueued(asked) : null;

  async function load(query: string) {
    setLoading(true);
    setNotice(null);
    try {
      const r = await api<{ sale: ReturnableSale }>(`/api/returns/sale?${query}`);
      setSale(r.sale);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setLoading(false);
  }

  useEffect(() => {
    if (asked && !queued) void load(`id=${encodeURIComponent(asked)}`);
  }, [asked]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>مرتجع</h1>
          <p>الزبون رجّع حاجة؟ اختار البيعة الأصلية وسجّل المرتجع</p>
        </div>
      </div>
      {queued ? (
        <div className="alert a-warn" role="alert">
          <Icon name="wifioff" size={18} />
          <span>البيعة دي لسه على الجهاز ومتبعتتش للسيستم. ابعتها الأول (وصّل النت وافتح الرئيسية)، وبعدين سجّل المرتجع.</span>
        </div>
      ) : saved ? (
        <Done saved={saved} />
      ) : sale ? (
        <ReturnForm
          key={sale.id}
          sale={sale}
          onSaved={setSaved}
          onReload={() => load(`id=${sale.id}`)}
          onCancel={() => {
            setSale(null);
            setNotice(null);
          }}
        />
      ) : (
        <FindSale loading={loading} notice={notice} onFind={load} />
      )}
    </>
  );
}

/** Scan the receipt, type the S-number, or pick a product and one of its recent sales. */
function FindSale({ loading, notice, onFind }: { loading: boolean; notice: Notice; onFind: (query: string) => void }) {
  const [typed, setTyped] = useState('');
  const [camera, setCamera] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [productList, setProductList] = useState<Product[] | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [recent, setRecent] = useState<RecentSale[] | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);

  useEffect(() => {
    api<{ products: Product[] }>('/api/products').then(
      (r) => setProductList(r.products),
      () => setProductList([]),
    );
  }, []);

  function byNumber(text: string) {
    const n = parseSaleNumber(text);
    if (n === null) return setProblem('اكتب رقم البيعة زي S-0001، أو امسح الباركود اللي على الإيصال.');
    setProblem(null);
    onFind(`number=${n}`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    byNumber(typed);
  }

  async function pickProduct(p: Product) {
    setProduct(p);
    setRecent(null);
    setRecentError(null);
    try {
      setRecent((await api<{ sales: RecentSale[] }>(`/api/returns/recent?product=${p.id}`)).sales);
    } catch (err) {
      setRecentError(errorText(err));
    }
  }

  return (
    <div className="stack">
      <form className="card stack tight" onSubmit={submit}>
        <h2>البيعة الأصلية</h2>
        <label className="label" htmlFor="sale-number">امسح الباركود اللي على الإيصال، أو اكتب رقم البيعة</label>
        <div className="searchbar">
          <input
            className="input ltr"
            id="sale-number"
            dir="ltr"
            placeholder="S-0001"
            autoComplete="off"
            style={{ textAlign: 'right' }}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="button" className="icon-btn dark" aria-label="امسح باركود الإيصال" aria-pressed={camera} onClick={() => setCamera((on) => !on)}>
            <Icon name="barcode" />
          </button>
          <button className="btn btn-primary" type="submit" disabled={loading}>{loading ? 'لحظة…' : 'دوّر'}</button>
        </div>
        {camera && (
          <Camera
            active
            code={null}
            onCode={(code) => {
              setCamera(false);
              setTyped(code);
              byNumber(code);
            }}
          />
        )}
        {problem && <NoticeBox notice={{ kind: 'bad', text: problem }} />}
        <NoticeBox notice={notice} />
      </form>

      <section className="card stack tight">
        <h2>مفيش إيصال؟</h2>
        <p className="small muted">دوّر على المنتج، واختار البيعة من آخر البيعات اللي فيها.</p>
        {productList === null ? (
          <p className="small muted">لحظة…</p>
        ) : (
          <ProductPicker products={productList} onPick={(p) => void pickProduct(p)} missing="اتأكد من الاسم، أو امسح باركود المنتج." />
        )}
        {product && (
          <div className="stack tight">
            <div className="bold">آخر البيعات اللي فيها {product.name}</div>
            {recentError && <NoticeBox notice={{ kind: 'bad', text: recentError }} />}
            {recent?.length === 0 && <div className="empty small">المنتج ده لسه ماتباعش.</div>}
            {recent?.map((s) => (
              <button key={s.id} type="button" className="prow" style={{ textAlign: 'start', width: '100%', background: 'transparent', border: 0, borderBottom: '1px dashed var(--line)', cursor: 'pointer' }} onClick={() => onFind(`id=${s.id}`)} disabled={loading}>
                <span className="info">
                  <span className="name ltr">{saleNumber(s.number)}</span>
                  <br />
                  <span className="meta">
                    {timeWhen(s.createdAt)} · {s.createdByName} · <span className="ltr">{s.qty} × {formatAmount(s.unitPrice)}</span>
                  </span>
                </span>
                <span className="end">
                  {s.returnable > 0 ? <span className="badge b-info">اختار</span> : <span className="badge b-out">رجعت كلها</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ReturnForm({ sale, onSaved, onReload, onCancel }: { sale: ReturnableSale; onSaved: (r: ReturnView) => void; onReload: () => void; onCancel: () => void }) {
  const single = sale.lines.filter((l) => l.returnable > 0).length === 1;
  const [picks, setPicks] = useState<Record<string, Pick>>(() =>
    Object.fromEntries(sale.lines.map((l) => [l.saleLineId, { qty: single && l.returnable > 0 ? 1 : 0, resellable: true }])),
  );
  const [reason, setReason] = useState<string>(RETURN_REASONS[0]);
  const [otherReason, setOtherReason] = useState('');
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState<RefundFrom | null>(null); // the answer to "الفلوس طلعت منين؟"
  const [id] = useState(newId); // one id per form: sending again (no answer, double tap) saves once
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const set = (lineId: string, change: Partial<Pick>) => setPicks((p) => ({ ...p, [lineId]: { ...p[lineId]!, ...change } }));
  const chosen = sale.lines.map((l) => ({ line: l, pick: picks[l.saleLineId]! })).filter((x) => x.pick.qty > 0);
  const total = chosen.reduce((sum, x) => sum + x.pick.qty * x.line.unitPrice, 0);
  const totalPieces = chosen.reduce((n, x) => n + x.pick.qty, 0);
  const showCosts = sale.lines.every((l) => l.unitCost !== undefined);
  const costBack = chosen.filter((x) => x.pick.resellable).reduce((sum, x) => sum + x.pick.qty * (x.line.unitCost ?? 0), 0);
  const damagedCost = chosen.filter((x) => !x.pick.resellable).reduce((sum, x) => sum + x.pick.qty * (x.line.unitCost ?? 0), 0);
  const age = daysSince(sale.createdAt);
  const { drawer } = sale;
  const drawerShort = !drawer.closed && drawer.cash !== null && total > drawer.cash;
  const refundFrom: RefundFrom | null = drawer.closed ? 'outside' : drawerShort ? asked : 'drawer';
  const nothingLeft = sale.lines.every((l) => l.returnable === 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (totalPieces === 0) return setNotice({ kind: 'bad', text: 'اختار قطعة واحدة على الأقل ترجع.' });
    const why = reason === RETURN_OTHER_REASON ? otherReason.trim() : reason;
    if (!why) return setNotice({ kind: 'bad', text: 'اكتب سبب المرتجع.' });
    if (!refundFrom) return setNotice({ kind: 'bad', text: 'قولّنا الفلوس طلعت منين: من الدرج ولا من برا الدرج؟' });
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<ReturnSaved>('/api/returns', {
        method: 'POST',
        body: {
          id,
          saleId: sale.id,
          lines: chosen.map((x) => ({ saleLineId: x.line.saleLineId, qty: x.pick.qty, resellable: x.pick.resellable })),
          reason: why,
          note: note.trim() || null,
          refundFrom,
        },
      });
      onSaved(r.return);
      window.scrollTo(0, 0);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
      setBusy(false);
      // The sale or the drawer changed meanwhile (another return, the day was closed): show the fresh numbers.
      if (err instanceof ApiError && (err.code === 'too_many' || err.code === 'day_closed')) onReload();
    }
  }

  return (
    <form className="split" onSubmit={submit}>
      <div className="stack">
        <section className="card">
          <div className="card-head">
            <h2>البيعة الأصلية</h2>
            <span className="badge b-tomato ltr">{saleNumber(sale.number)}</span>
          </div>
          <div className="kv"><span className="k">التاريخ</span><span className="v">{timeWhen(sale.createdAt)}</span></div>
          <div className="kv"><span className="k">باعها</span><span className="v">{sale.createdByName}</span></div>
          <div className="kv"><span className="k">الدفع</span><span className="v">كاش</span></div>
          {sale.lines.map((l) => (
            <div className="prow" style={{ marginTop: 10 }} key={l.saleLineId}>
              <span className="thumb">{thumbText(l.productName)}</span>
              <span className="info">
                <span className="name">{l.productName}</span>
                <span className="meta" style={{ display: 'block' }}>
                  {l.category && `${l.category} · `}اتباعت بـ {formatMoney(l.unitPrice)} للقطعة
                </span>
              </span>
              <span className="end">
                <span className="badge b-info">اتباع {pieces(l.qty)}</span>
                {l.returned > 0 && <span className="badge b-low">رجع {pieces(l.returned)} قبل كده</span>}
              </span>
            </div>
          ))}
        </section>

        {age > RETURN_WARN_DAYS && (
          <div className="alert a-warn">
            <Icon name="alert" size={18} />
            <span>البيعة دي من {days(age)} (أكتر من {RETURN_WARN_DAYS} يوم). المرتجع مسموح، بس اتأكد إن الحاجة سليمة ومن المحل.</span>
          </div>
        )}

        {nothingLeft ? (
          <div className="alert a-info">
            <Icon name="info" size={18} />
            <span>كل اللي في البيعة دي رجع قبل كده. مفيش حاجة تانية ترجع منها.</span>
          </div>
        ) : (
          <section className="card stack">
            <h2>هيرجع كام؟</h2>
            {sale.lines.map((l) => {
              const pick = picks[l.saleLineId]!;
              if (l.returnable === 0) {
                return (
                  <div className="row between" key={l.saleLineId}>
                    <div className="bold">{l.productName}</div>
                    <span className="badge b-out">رجعت كلها</span>
                  </div>
                );
              }
              const step = (n: number) => set(l.saleLineId, { qty: Math.min(l.returnable, Math.max(0, pick.qty + n)) });
              return (
                <div className="stack tight" key={l.saleLineId}>
                  <div className="row between">
                    <div>
                      <div className="bold">{sale.lines.length > 1 ? l.productName : 'الكمية المرتجعة'}</div>
                      <div className="hint">
                        أقصى حاجة {pieces(l.returnable)} {l.returned > 0 ? '(الباقي من البيعة دي)' : '(اللي اتباعوا في البيعة دي)'}
                      </div>
                    </div>
                    <span className="stepper">
                      <button type="button" aria-label="زوّد" onClick={() => step(1)}><Icon name="plus" size={18} /></button>
                      <input
                        type="number"
                        min={0}
                        max={l.returnable}
                        inputMode="numeric"
                        value={pick.qty}
                        aria-label={`الكمية المرتجعة من ${l.productName}`}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          set(l.saleLineId, { qty: Number.isInteger(n) ? Math.min(l.returnable, Math.max(0, n)) : 0 });
                        }}
                      />
                      <button type="button" aria-label="قلّل" onClick={() => step(-1)}><Icon name="minus" size={18} /></button>
                    </span>
                  </div>
                  {pick.qty > 0 && (
                    <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack tight">
                      <legend className="label" style={{ marginBottom: 8 }}>حالة {pick.qty > 1 ? 'القطع' : 'القطعة'}</legend>
                      <label className="choice">
                        <input type="radio" name={`cond-${l.saleLineId}`} checked={pick.resellable} onChange={() => set(l.saleLineId, { resellable: true })} />
                        <span>صالحة للبيع<small>ترجع للرف والمخزون يزيد</small></span>
                      </label>
                      <label className="choice">
                        <input type="radio" name={`cond-${l.saleLineId}`} checked={!pick.resellable} onChange={() => set(l.saleLineId, { resellable: false })} />
                        <span>تالفة<small>بتتسجل كخسارة، ومش بترجع للمخزون اللي بيتباع</small></span>
                      </label>
                    </fieldset>
                  )}
                </div>
              );
            })}

            <div className="field">
              <label htmlFor="reason">السبب</label>
              <select className="select" id="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
                {[...RETURN_REASONS, RETURN_OTHER_REASON].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            {reason === RETURN_OTHER_REASON && (
              <div className="field">
                <label htmlFor="reason-other">اكتب السبب</label>
                <input className="input" id="reason-other" maxLength={RETURN_REASON_MAX} value={otherReason} onChange={(e) => setOtherReason(e.target.value)} required />
              </div>
            )}
            <div className="field">
              <label htmlFor="note">ملاحظة (اختياري)</label>
              <input className="input" id="note" maxLength={RETURN_NOTE_MAX} placeholder="مثلاً: العلبة مقفولة لسه" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </section>
        )}
      </div>

      <aside className="stack">
        <section className="card">
          <h2 style={{ marginBottom: 8 }}>ملخص المرتجع</h2>
          {chosen.length === 0 && <p className="small muted">لسه مااخترتش قطع ترجع.</p>}
          {chosen.map(({ line, pick }) => (
            <div className="kv" key={line.saleLineId}>
              <span className="k">{line.productName}{pick.resellable ? '' : ' (تالفة)'}</span>
              <span className="v ltr">{pick.qty} × {formatAmount(line.unitPrice)}</span>
            </div>
          ))}
          {chosen
            .filter((x) => x.pick.resellable)
            .map(({ line, pick }) => (
              <div className="kv" key={`stock-${line.saleLineId}`}>
                <span className="k">المخزون{chosen.length > 1 ? ` (${line.productName})` : ''}</span>
                <span className="v">{count(line.onHand)} ← {count(line.onHand + pick.qty)}</span>
              </div>
            ))}
          {showCosts && costBack > 0 && <div className="kv"><span className="k">التكلفة اللي هترجع</span><span className="v">{formatMoney(costBack)}</span></div>}
          {showCosts && damagedCost > 0 && <div className="kv"><span className="k">بضاعة تالفة (خسارة)</span><span className="v">{formatMoney(damagedCost)}</span></div>}
          <div className="kv total"><span className="k">هترجّع للزبون</span><span className="v">{formatMoney(total)}</span></div>

          {total > 0 && <RefundSource drawer={drawer} total={total} short={drawerShort} asked={asked} onAsk={setAsked} />}

          <div className="stack tight" style={{ marginTop: 14 }}>
            <NoticeBox notice={notice} />
            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy || nothingLeft || totalPieces === 0}>
              {busy ? 'لحظة…' : 'سجّل المرتجع'}
            </button>
            <button className="btn btn-ghost btn-block" type="button" onClick={onCancel} disabled={busy}>إلغاء</button>
          </div>
        </section>
      </aside>
    </form>
  );
}

/** Where the refund comes from (decisions 6–7). */
function RefundSource({ drawer, total, short, asked, onAsk }: { drawer: ReturnableSale['drawer']; total: number; short: boolean; asked: RefundFrom | null; onAsk: (v: RefundFrom) => void }) {
  if (drawer.closed) {
    return (
      <div className="alert a-warn" style={{ marginTop: 12 }}>
        <Icon name="lock" size={18} />
        <span>النهارده اتقفل خلاص، فالفلوس هتطلع <b>من برا الدرج</b> ومش هتدخل في قفل اليوم.</span>
      </div>
    );
  }
  if (!short) {
    return (
      <div className="alert a-info" style={{ marginTop: 12 }}>
        <Icon name="cash" size={18} />
        <span>الفلوس هتطلع <b>كاش من الدرج</b>، وهتتخصم من حساب قفل اليوم.</span>
      </div>
    );
  }
  return (
    <div className="stack tight" style={{ marginTop: 12 }}>
      <div className="alert a-warn">
        <Icon name="alert" size={18} />
        <span>المفروض في الدرج دلوقتي {formatMoney(drawer.cash ?? 0)} بس، والمرتجع {formatMoney(total)}</span>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack tight">
        <legend className="label" style={{ marginBottom: 8 }}>الفلوس طلعت منين؟</legend>
        <label className="choice">
          <input type="radio" name="refund-from" checked={asked === 'drawer'} onChange={() => onAsk('drawer')} />
          <span>من الدرج<small>هتتخصم من حساب قفل اليوم</small></span>
        </label>
        <label className="choice">
          <input type="radio" name="refund-from" checked={asked === 'outside'} onChange={() => onAsk('outside')} />
          <span>من برا الدرج<small>مش هتدخل في قفل اليوم</small></span>
        </label>
      </fieldset>
    </div>
  );
}

/** The saved return: its R-number, the refund, and what next (a new sale for an exchange, decision 10). */
function Done({ saved }: { saved: ReturnView }) {
  const totalPieces = saved.lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="stack narrow-page" style={{ marginInline: 'auto', width: '100%' }}>
      <div className="card done">
        <span className="check"><Icon name="check" size={44} /></span>
        <h1>تمام! المرتجع اتسجل</h1>
        <p className="muted">
          مرتجع رقم <span className="ltr">{returnNumber(saved.number)}</span> · من بيعة <span className="ltr">{saleNumber(saved.saleNumber)}</span> · {timeWhen(saved.createdAt)}
        </p>
      </div>
      <section className="card">
        {saved.lines.map((l) => (
          <div className="kv" key={l.id}>
            <span className="k">{l.productName}{l.resellable ? '' : ' (تالفة)'}</span>
            <span className="v"><span className="ltr">{l.qty} × {formatAmount(l.refund / l.qty)}</span></span>
          </div>
        ))}
        <div className="kv"><span className="k">الكمية</span><span className="v">{count(totalPieces)}</span></div>
        {saved.lines
          .filter((l) => l.resellable)
          .map((l) => (
            <div className="kv" key={`stock-${l.id}`}>
              <span className="k">فاضل في المحل{saved.lines.length > 1 ? ` (${l.productName})` : ''}</span>
              <span className="v">{count(l.onHand)}</span>
            </div>
          ))}
        <div className="kv"><span className="k">الفلوس طلعت</span><span className="v">{saved.refundFrom === 'drawer' ? 'من الدرج' : 'من برا الدرج'}</span></div>
        {saved.damagedCost !== undefined && saved.damagedCost > 0 && (
          <div className="kv"><span className="k">بضاعة تالفة (خسارة)</span><span className="v">{formatMoney(saved.damagedCost)}</span></div>
        )}
        <div className="kv total"><span className="k">رجّعت للزبون</span><span className="v">{formatMoney(saved.total)}</span></div>
      </section>
      <div className="alert a-info">
        <Icon name="info" size={18} />
        <span>الزبون عايز يبدّلها بحاجة تانية؟ اعمل بيعة جديدة عادي.</span>
      </div>
      <div className="grid g2">
        <a className="btn btn-primary btn-lg" href="/sell"><Icon name="cart" />بيعة جديدة</a>
        <a className="btn btn-outline btn-lg" href="/returns/new"><Icon name="ret" />مرتجع تاني</a>
      </div>
      <a className="btn btn-ghost btn-block" href="/">الرئيسية</a>
    </div>
  );
}
