// mockups/purchase.html — when we bought it (today by default, or a past day for stock already on the shelf),
// who we bought from (required; "مش فاكر" only for past days), the goods with the real cost per piece, and
// where the money came from (past days: always from outside the drawer). Users who may see costs get the
// last price and where it came from on each line; others type what they paid and see no earlier costs
// (owner decision 5). What is typed is kept on the device (owner review 2026-12-23) until it is saved or
// "امسح"; its id is kept with it, so the server saves it once even if it is sent twice.
// Owner adjustments 2026-12-23 (owner only): "دفعنا كام" (the rest is owed to the supplier, with an optional
// day to pay it by), and a new selling price on a line whose cost changed.
import { useEffect, useRef, useState } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { productCount } from '../../shared/plural.ts';
import { thumbText, type Product } from '../../shared/products.ts';
import { MAX_QTY } from '../../shared/stock.ts';
import { cairoToday, PAID_FROM_LABELS, type PaidFrom, type PurchaseView, type SupplierOption, type SupplierPrice } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { count, dayMonth, errorText, newId, NoticeBox, priceWhen, StockBadge, type Notice } from '../ui.tsx';
import { NewProductForm, ProductPicker, SupplierForm, type BoughtNow } from './InlineForms.tsx';

/**
 * price: a new selling price typed on the line (owner); missing = the product's price stays.
 * created: the product was made in this purchase with its selling price, so the line doesn't ask for it again.
 */
type Line = { productId: string; qty: string; cost: string; price?: string; created?: true };

/** The purchase being entered, as kept on the device. purchasedOn '' = today; paidNow null = all of it (follows the total). */
type Draft = { id: string; purchasedOn: string; supplierId: string; paidFrom: PaidFrom; lines: Line[]; newProduct: boolean; paidNow?: string | null; dueOn?: string };

const blankDraft = (): Draft => ({ id: newId(), purchasedOn: '', supplierId: '', paidFrom: 'outside', lines: [], newProduct: false, paidNow: null, dueOn: '' });

/** Piasters as typed pounds: 120000 → "1200", 120050 → "1200.50". */
const poundsText = (piasters: number) => (piasters % 100 === 0 ? String(piasters / 100) : (piasters / 100).toFixed(2));

const NEW_SUPPLIER = '__new__';
const NO_SUPPLIER = '__none__'; // "مش فاكر": past days only

/** "+100، +12%" against the last cost. */
function diffText(cost: number, last: number) {
  const d = cost - last;
  const sign = d > 0 ? '+' : '−';
  const pct = last > 0 ? `، ${sign}${Math.round((Math.abs(d) / last) * 100)}%` : '';
  return `${sign}${formatAmount(Math.abs(d))}${pct}`;
}

const parseQty = (q: string) => (/^\d+$/.test(q.trim()) ? Number(q.trim()) : null);

export function Purchase({ me }: { me: Me }) {
  const costs = can(me, 'viewCosts');
  const owner = me.role === 'owner';
  const mayAddProducts = can(me, 'addProducts');
  const [draft, setDraft, clearDraft] = useDraft(draftKey('purchase', me.id), blankDraft);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastPrice, setLastPrice] = useState<Record<string, SupplierPrice | null>>({});
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [prefill, setPrefill] = useState<string | undefined>(undefined);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const asked = useRef(new Set<string>());

  const today = cairoToday();
  const day = draft.purchasedOn || today;
  const pastDated = day < today;
  const change = (c: Partial<Draft>) => setDraft((d) => ({ ...d, ...c }));

  useEffect(() => {
    Promise.all([api<{ products: Product[] }>('/api/products'), api<{ suppliers: (SupplierOption & { active?: boolean })[] }>('/api/suppliers')]).then(
      ([p, s]) => {
        setProducts(p.products);
        setSuppliers(s.suppliers.filter((x) => x.active !== false));
        // "اشتري منه" from a product page: add it once (a reload must not add it again).
        const start = new URLSearchParams(window.location.search).get('product');
        const first = start && p.products.find((x) => x.id === start);
        if (first) addLine(first, false);
        if (start) window.history.replaceState(null, '', '/purchase');
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  // The last price of each line's product (users who see costs), also for lines restored from the draft.
  useEffect(() => {
    if (!costs) return;
    for (const l of draft.lines) {
      if (asked.current.has(l.productId)) continue;
      asked.current.add(l.productId);
      api<{ supplierPrices?: SupplierPrice[] }>(`/api/products/${l.productId}`).then(
        (r) => setLastPrice((m) => ({ ...m, [l.productId]: r.supplierPrices?.[0] ?? null })),
        () => {},
      );
    }
  }, [draft.lines]);

  /** Owner decision 9: the same product picked again goes to its line (+1); from "اشتري منه" it is only shown. */
  function addLine(product: Product, addOne = true) {
    setNotice(null);
    setHighlight(product.id);
    setDraft((d) => {
      if (!d.lines.some((l) => l.productId === product.id)) return { ...d, lines: [...d.lines, { productId: product.id, qty: '1', cost: '' }] };
      if (!addOne) return d;
      return { ...d, lines: d.lines.map((l) => (l.productId === product.id ? { ...l, qty: String((parseQty(l.qty) ?? 0) + 1) } : l)) };
    });
  }

  /** A product made in this purchase's new-product form: its line comes complete (quantity and cost typed there). */
  function addCreatedLine(product: Product, bought: BoughtNow) {
    setNotice(null);
    setHighlight(product.id);
    setDraft((d) => {
      const line: Line = { productId: product.id, qty: bought.qty, cost: bought.cost, created: true };
      const existing = d.lines.find((l) => l.productId === product.id);
      if (!existing) return { ...d, lines: [...d.lines, line] };
      // An existing product picked instead of a new one, already on the list: add the pieces, use the cost typed now.
      const qty = String((parseQty(existing.qty) ?? 0) + (parseQty(bought.qty) ?? 0));
      return { ...d, lines: d.lines.map((l) => (l.productId === product.id ? { ...l, qty, cost: bought.cost } : l)) };
    });
  }

  const update = (productId: string, c: Partial<Line>) => setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.productId === productId ? { ...l, ...c } : l)) }));
  const remove = (productId: string) => setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.productId !== productId) }));

  function setDay(value: string) {
    setNotice(null);
    const on = !value || value === today ? '' : value;
    // "مش فاكر" is for past days only: back to today means picking a supplier again.
    setDraft((d) => ({ ...d, purchasedOn: on, supplierId: !on && d.supplierId === NO_SUPPLIER ? '' : d.supplierId }));
  }

  function openNewProduct(text: string) {
    setPrefill(text || undefined);
    change({ newProduct: true });
  }

  function startOver() {
    if (!window.confirm('تمسح الشراء ده وتبدأ من الأول؟ اللي كتبته هيتمسح.')) return;
    clearDraft();
    setNotice(null);
    setPrefill(undefined);
    setAddingSupplier(false);
  }

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!products) return null;

  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = draft.lines.flatMap((l) => {
    const product = byId.get(l.productId);
    return product ? [{ ...l, product }] : [];
  });
  const totals = lines.map((l) => (parseQty(l.qty) ?? 0) * (parsePounds(l.cost) ?? 0));
  const total = totals.reduce((a, b) => a + b, 0);
  const pieceCount = lines.reduce((n, l) => n + (parseQty(l.qty) ?? 0), 0);
  const supplier = suppliers.find((s) => s.id === draft.supplierId);
  const noSupplier = pastDated && draft.supplierId === NO_SUPPLIER;
  const started = lines.length > 0 || draft.supplierId !== '' || draft.purchasedOn !== '';
  // "دفعنا كام": the owner only, and not for "مش فاكر" (nobody to owe the rest to). Otherwise all of it.
  const mayOwe = owner && !noSupplier;
  const paidTyped = mayOwe && draft.paidNow != null;
  const paidNow = paidTyped ? parsePounds(draft.paidNow!) : total;
  const rest = paidNow === null ? null : total - paidNow;

  async function confirm() {
    if (sending.current) return; // a double tap sends once (the server also saves this id once)
    setNotice(null);
    if (day > today) return setNotice({ kind: 'bad', text: 'التاريخ ده لسه مجاش. اختار النهارده أو يوم فات.' });
    if (!supplier && !noSupplier) return setNotice({ kind: 'bad', text: pastDated ? 'اختار اشترينا من مين الأول، أو "مش فاكر".' : 'اختار اشترينا من مين الأول.' });
    if (lines.length === 0) return setNotice({ kind: 'bad', text: 'ضيف منتج واحد على الأقل.' });
    const body = [];
    for (const l of lines) {
      const qty = parseQty(l.qty);
      const unitCost = parsePounds(l.cost);
      if (qty === null || qty < 1 || qty > MAX_QTY) return setNotice({ kind: 'bad', text: `اكتب كمية ${l.product.name} (رقم صحيح من 1 وطالع).` });
      if (unitCost === null) return setNotice({ kind: 'bad', text: `اكتب سعر شراء القطعة لـ${l.product.name}.` });
      // A new selling price: only on a line whose cost changed (the owner sees it there), and only when different.
      const showsPrice = owner && !l.created && unitCost !== (l.product.lastCost ?? null);
      const newPrice = showsPrice && l.price !== undefined ? parsePounds(l.price) : null;
      if (showsPrice && l.price !== undefined && (newPrice === null || newPrice <= 0)) return setNotice({ kind: 'bad', text: `اكتب سعر البيع الجديد لـ${l.product.name} (أكبر من صفر).` });
      body.push({ productId: l.product.id, qty, unitCost, ...(newPrice !== null && newPrice !== l.product.defaultPrice && { newPrice }) });
    }
    if (paidNow === null || rest === null || rest < 0) return setNotice({ kind: 'bad', text: `اكتب دفعنا كام، بالأرقام: من صفر لحد ${formatMoney(total)}.` });
    const dueOn = rest > 0 && draft.dueOn ? draft.dueOn : undefined;
    if (dueOn && dueOn < day) return setNotice({ kind: 'bad', text: 'ميعاد السداد قبل يوم الشراء.' });
    sending.current = true;
    setBusy(true);
    try {
      const { purchase } = await api<{ purchase: PurchaseView }>('/api/purchases', {
        method: 'POST',
        body: {
          id: draft.id,
          purchasedOn: draft.purchasedOn || undefined, // missing = today on the server's clock
          supplierId: noSupplier ? null : supplier!.id,
          paidFrom: pastDated ? 'outside' : draft.paidFrom,
          ...(paidTyped && { paidNow, dueOn }),
          lines: body,
        },
      });
      clearDraft();
      navigate(`/purchases/${purchase.id}?done=1`);
      return;
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) }); // the draft keeps its id: a retry can't save twice
    }
    sending.current = false;
    setBusy(false);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>تسجيل شراء</h1>
          <p>ضيف البضاعة اللي وصلت بالسعر اللي دفعته فعلاً</p>
        </div>
      </div>
      <div className="split">
        <div className="stack">
          <section className="card stack tight">
            <div className="field">
              <label htmlFor="day">اشترينا إمتى؟</label>
              <div className="row">
                <input className="input" id="day" type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} style={{ flex: '1 1 200px', minWidth: 0 }} />
                {pastDated && (
                  <button className="btn btn-outline btn-sm" type="button" style={{ minHeight: 48 }} onClick={() => setDay('')}>النهارده</button>
                )}
              </div>
              <span className="hint">
                {pastDated
                  ? `شراء بتاريخ قديم (${dayMonth(day)}): للبضاعة اللي كانت في المحل قبل السيستم أو فاتورة فاتت. بيتحسب في شهر التاريخ ده.`
                  : 'النهارده. لو البضاعة دي متشترية قبل كده (موجودة في المحل من زمان)، اختار يوم الشراء.'}
              </span>
            </div>

            <div className="field">
              <label htmlFor="sup">اشترينا من مين؟ <span style={{ color: 'var(--tomato)' }}>*</span></label>
              <div className="row">
                <select
                  className="select input"
                  id="sup"
                  required
                  style={{ flex: '1 1 220px', minWidth: 0 }}
                  value={supplier || noSupplier ? draft.supplierId : ''}
                  onChange={(e) => (e.target.value === NEW_SUPPLIER ? setAddingSupplier(true) : change({ supplierId: e.target.value }))}
                >
                  <option value="" disabled>اختار المورّد…</option>
                  {pastDated && <option value={NO_SUPPLIER}>مش فاكر</option>}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.area ? `${s.name} · ${s.area}` : s.name}</option>
                  ))}
                  <option value={NEW_SUPPLIER}>+ ضيف مورّد جديد</option>
                </select>
                <button className="btn btn-outline btn-sm" type="button" style={{ minHeight: 48 }} onClick={() => setAddingSupplier(true)}>
                  <Icon name="plus" size={18} />
                  مورّد جديد
                </button>
              </div>
              <span className="hint">
                المحل أو التاجر اللي جبنا منه البضاعة دي. الشراء الواحد بيبقى من مورّد واحد.
                {pastDated && ' لو مش فاكر، اختار "مش فاكر".'}
              </span>
            </div>
            {addingSupplier && (
              <SupplierForm
                withArea={owner}
                onCancel={() => setAddingSupplier(false)}
                onSaved={(s) => {
                  setSuppliers((list) => [...list, s].sort((a, b) => a.name.localeCompare(b.name)));
                  change({ supplierId: s.id });
                  setAddingSupplier(false);
                }}
              />
            )}
          </section>

          <ProductPicker products={products} onPick={(p) => addLine(p)} onNew={mayAddProducts ? openNewProduct : undefined} />
          {draft.newProduct && mayAddProducts && (
            <NewProductForm
              key={prefill ?? ''}
              me={me}
              prefill={prefill}
              purchase
              onCancel={() => {
                setPrefill(undefined);
                change({ newProduct: false });
              }}
              onSaved={(p, bought) => {
                setProducts((list) => (list && !list.some((x) => x.id === p.id) ? [...list, p] : list));
                setPrefill(undefined);
                change({ newProduct: false });
                if (bought) addCreatedLine(p, bought);
                else addLine(p);
              }}
            />
          )}

          <section className="card stack">
            <div className="card-head" style={{ marginBottom: 0 }}>
              <h2>البضاعة</h2>
              <span className="small muted">{lines.length ? productCount(lines.length) : ''}</span>
            </div>
            {lines.length === 0 && <div className="empty small">دوّر على المنتج فوق أو امسح الباركود عشان تضيفه.</div>}
            {lines.map((l, i) => (
              <div key={l.productId}>
                {i > 0 && <div className="divider" />}
                <LineEditor
                  line={l}
                  product={l.product}
                  lineTotal={totals[i]!}
                  costs={costs}
                  owner={owner}
                  last={lastPrice[l.productId]}
                  highlight={highlight === l.productId}
                  onChange={(c) => update(l.productId, c)}
                  onRemove={() => remove(l.productId)}
                />
              </div>
            ))}
          </section>

          <section className="card stack">
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack tight">
              <legend className="label" style={{ marginBottom: 8 }}>الفلوس اتدفعت منين؟</legend>
              {pastDated ? (
                <div className="alert a-info">
                  <Icon name="info" size={18} />
                  <span>شراء بتاريخ قديم بيتسجل <b>{PAID_FROM_LABELS.outside}</b>، ومش بيتخصم من درج النهارده.</span>
                </div>
              ) : (
                <div className="grid g2">
                  <label className="choice">
                    <input type="radio" name="paid" checked={draft.paidFrom === 'outside'} onChange={() => change({ paidFrom: 'outside' })} />
                    <span>{PAID_FROM_LABELS.outside}<small>صاحب المحل دفع من جيبه</small></span>
                  </label>
                  <label className="choice">
                    <input type="radio" name="paid" checked={draft.paidFrom === 'drawer'} onChange={() => change({ paidFrom: 'drawer' })} />
                    <span>{PAID_FROM_LABELS.drawer}<small>هتتخصم في قفل اليوم</small></span>
                  </label>
                </div>
              )}
            </fieldset>
          </section>
          {mayOwe ? (
            <section className="card stack tight">
              <div className="field">
                <label htmlFor="paid-now">دفعنا كام؟</label>
                <div className="with-unit">
                  <input
                    className="input tnum"
                    id="paid-now"
                    inputMode="decimal"
                    value={paidTyped ? draft.paidNow! : poundsText(total)}
                    onChange={(e) => change({ paidNow: e.target.value })}
                  />
                  <span className="unit">ج.م.</span>
                </div>
                <span className="hint">{paidTyped ? 'لو دفعنا جزء، الباقي بيتسجل على المورّد وتدفعه بعدين من صفحة المورّدين.' : 'المكتوب هو الإجمالي (دفعنا كله). لو دفعنا جزء بس، اكتب اللي دفعناه.'}</span>
              </div>
              {draft.paidNow != null && (
                <button className="btn btn-ghost btn-sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => change({ paidNow: null, dueOn: '' })}>دفعنا كله</button>
              )}
              {draft.paidNow != null && paidNow === null && <NoticeBox notice={{ kind: 'bad', text: 'اكتب المبلغ بالأرقام، زي 2000 أو 12.50.' }} />}
              {rest !== null && rest < 0 && <NoticeBox notice={{ kind: 'bad', text: `ده أكتر من الإجمالي (${formatMoney(total)}).` }} />}
              {rest !== null && rest > 0 && (
                <>
                  <div className="alert a-warn">
                    <Icon name="alert" size={18} />
                    <span><b>الباقي علينا لـ{supplier?.name ?? 'المورّد'}: {formatMoney(rest)}.</b> بيتسجل على المورّد لحد ما ندفعه.</span>
                  </div>
                  <div className="field">
                    <label htmlFor="due-on">ندفع الباقي إمتى؟ <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
                    <input className="input" id="due-on" type="date" min={day} value={draft.dueOn ?? ''} onChange={(e) => change({ dueOn: e.target.value })} />
                    <span className="hint">لو الميعاد فات والباقي لسه متدفعش، المورّد بيبان في قايمة المورّدين.</span>
                  </div>
                </>
              )}
            </section>
          ) : (
            owner && noSupplier && (
              <div className="alert a-info">
                <Icon name="info" size={18} />
                <span>لما المورّد "مش فاكر"، الشراء بيتسجل مدفوع كله: مفيش حد نسجل عليه باقي.</span>
              </div>
            )
          )}
        </div>

        <aside className="stack">
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>مراجعة الشراء</h2>
            <div className="kv"><span className="k">التاريخ</span><span className="v">{pastDated ? dayMonth(day) : `النهارده · ${dayMonth(day)}`}</span></div>
            <div className="kv">
              <span className="k">المورّد</span>
              <span className="v">{supplier?.name ?? (noSupplier ? 'مش فاكر' : <span className="muted" style={{ fontWeight: 400 }}>لسه مختارتش</span>)}</span>
            </div>
            <div className="kv"><span className="k">عدد القطع</span><span className="v">{count(pieceCount)}</span></div>
            {lines.map((l) => (
              <div className="kv" key={l.productId}>
                <span className="k">{l.product.name} بعد الشراء</span>
                <span className="v">{l.product.onHand} ← {count(l.product.onHand + (parseQty(l.qty) ?? 0))}</span>
              </div>
            ))}
            <div className="kv total"><span className="k">إجمالي الشراء</span><span className="v">{formatMoney(total)}</span></div>
            {paidTyped && paidNow !== null && rest !== null && rest > 0 && (
              <>
                <div className="kv"><span className="k">دفعنا</span><span className="v">{formatMoney(paidNow)}</span></div>
                <div className="kv"><span className="k">الباقي علينا</span><span className="v">{formatMoney(rest)}{draft.dueOn ? ` · لحد ${dayMonth(draft.dueOn)}` : ''}</span></div>
              </>
            )}
            <NoticeBox notice={notice} />
            <button className="btn btn-primary btn-block btn-lg" type="button" style={{ marginTop: 14 }} disabled={busy} onClick={() => void confirm()}>
              {busy ? 'بنسجّل…' : 'أكّد الشراء'}
            </button>
            <p className="small muted" style={{ marginTop: 10, textAlign: 'center' }}>الزرار بيشتغل مرة واحدة بس، حتى لو اتداس مرتين.</p>
          </section>
          {started && (
            <section className="card stack tight">
              <p className="small muted">اللي كتبته محفوظ على الجهاز ده لحد ما تأكّد الشراء، حتى لو خرجت من الصفحة أو قفلت الموبايل.</p>
              <button className="btn btn-ghost btn-block" type="button" disabled={busy} onClick={startOver}>
                <Icon name="x" />
                امسح وابدأ من الأول
              </button>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function LineEditor({
  line,
  product: p,
  lineTotal,
  costs,
  owner,
  last,
  highlight,
  onChange,
  onRemove,
}: {
  line: Line;
  product: Product;
  lineTotal: number;
  costs: boolean;
  owner: boolean;
  last: SupplierPrice | null | undefined;
  highlight: boolean;
  onChange: (change: Partial<Line>) => void;
  onRemove: () => void;
}) {
  const qty = parseQty(line.qty);
  const cost = line.cost.trim() ? parsePounds(line.cost) : null;
  const costId = `cost-${p.id}`;
  const lastCost = p.lastCost ?? null;
  const newPrice = line.price === undefined ? null : parsePounds(line.price);
  const step = (d: number) => onChange({ qty: String(Math.max(1, (qty ?? 0) + d)) });

  return (
    <div className="stack tight">
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="thumb">{thumbText(p.name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="bold">{p.name}</div>
          <div className="small muted">
            في المحل: <StockBadge onHand={p.onHand} />
            {costs && lastCost !== null && ` · آخر سعر شراء ${formatMoney(lastCost)}`}
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label={`شيل ${p.name}`} style={{ width: 40, height: 40 }} onClick={onRemove}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field">
          <span className="label">الكمية</span>
          <span className="stepper">
            <button type="button" aria-label="أقل" onClick={() => step(-1)}><Icon name="minus" size={18} /></button>
            <input type="number" min={1} inputMode="numeric" value={line.qty} onChange={(e) => onChange({ qty: e.target.value })} aria-label={`كمية ${p.name}`} />
            <button type="button" aria-label="أكتر" onClick={() => step(1)}><Icon name="plus" size={18} /></button>
          </span>
        </div>
        <div className="field" style={{ flex: 1, minWidth: 150 }}>
          <label htmlFor={costId}>سعر شراء القطعة</label>
          <div className="with-unit">
            <input className="input" id={costId} inputMode="decimal" value={line.cost} onChange={(e) => onChange({ cost: e.target.value })} autoFocus={highlight && !line.cost} />
            <span className="unit">ج.م.</span>
          </div>
        </div>
        <div className="stat" style={{ minWidth: 110, textAlign: 'end' }}>
          <div className="label">الإجمالي</div>
          <div className="bold tnum" style={{ fontSize: 20 }}>{formatMoney(lineTotal)}</div>
        </div>
      </div>
      {line.cost.trim() && cost === null && <NoticeBox notice={{ kind: 'bad', text: 'اكتب السعر بالأرقام، زي 950 أو 12.50.' }} />}
      {qty !== null && qty < 1 && <NoticeBox notice={{ kind: 'bad', text: 'الكمية من 1 وطالع.' }} />}
      {cost === 0 && (
        <div className="alert a-warn"><Icon name="alert" size={18} /><span>سعر الشراء صفر؟ لو دي عينة ببلاش تمام، غير كده صحّح السعر.</span></div>
      )}
      {costs && cost !== null && <CostNote product={p} cost={cost} last={last} owner={owner} />}
      {owner && !line.created && cost !== null && cost !== lastCost && (
        <div className="field">
          <label htmlFor={`sell-${p.id}`}>سعر البيع <span className="muted" style={{ fontWeight: 400 }}>(التكلفة اتغيرت: غيّره لو عايز)</span></label>
          <div className="with-unit">
            <input
              className="input tnum"
              id={`sell-${p.id}`}
              inputMode="decimal"
              value={line.price ?? poundsText(p.defaultPrice)}
              onChange={(e) => onChange({ price: e.target.value })}
            />
            <span className="unit">ج.م.</span>
          </div>
          <span className="hint">
            {newPrice !== null && newPrice !== p.defaultPrice
              ? `سعر البيع هيبقى ${formatMoney(newPrice)} بدل ${formatMoney(p.defaultPrice)}، ويتسجل في تاريخ الأسعار مع الشراء.`
              : `سعر البيع دلوقتي ${formatMoney(p.defaultPrice)}. لو غيّرته هنا بيتسجل في تاريخ الأسعار مع الشراء.`}
          </span>
          {line.price !== undefined && (newPrice === null || newPrice <= 0) && <NoticeBox notice={{ kind: 'bad', text: 'اكتب سعر البيع بالأرقام (أكبر من صفر).' }} />}
        </div>
      )}
    </div>
  );
}

/** For users who see costs: the last price and where it came from, and a warning when the cost reaches the selling price. */
function CostNote({ product, cost, last, owner }: { product: Product; cost: number; last: SupplierPrice | null | undefined; owner: boolean }) {
  const lastCost = product.lastCost ?? null;
  const from = last?.supplierName ?? product.lastSupplierName ?? null;
  const history = owner && <> · <a href={`/products/${product.id}/history`}>تاريخ الأسعار</a></>;
  return (
    <>
      {lastCost === null ? (
        <div className="alert a-info"><Icon name="info" size={18} /><span>أول سعر شراء للمنتج ده. هيبدأ بيه تاريخ الأسعار{history}.</span></div>
      ) : cost !== lastCost ? (
        <div className="alert a-info">
          <Icon name="trend" size={18} />
          <span>
            آخر سعر: {formatAmount(lastCost)}{from && ` من ${from}`}{last && ` (${priceWhen(last)})`} ← دلوقتي {formatAmount(cost)} (<span className="ltr">{diffText(cost, lastCost)}</span>){history}
          </span>
        </div>
      ) : (
        <div className="alert a-ok"><Icon name="check" size={18} /><span>نفس آخر سعر: {formatAmount(lastCost)}{from && ` من ${from}`}{history}</span></div>
      )}
      {cost >= product.defaultPrice && (
        <div className="alert a-warn">
          <Icon name="alert" size={18} />
          <span>
            <b>سعر الشراء ده قد سعر البيع ({formatMoney(product.defaultPrice)}) أو أكتر.</b> {owner ? 'غيّر سعر البيع تحت.' : 'قول لصاحب المحل يراجع سعر البيع.'}
          </span>
        </div>
      )}
    </>
  );
}
