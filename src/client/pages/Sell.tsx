// mockups/sell.html — find or scan, set the price agreed with the customer per line, cash received and the
// change. Below the selling price or more than the recorded stock: a warning, never a block (the sale is
// saved and flagged for the owner; owner adjustments 2026-12-23: no minimum price, the server compares with the
// selling price in force at the sale time). Employees see the selling price and the warnings, never costs.
// Owner and users who may add products can add an unknown product here (item 18); it goes into the cart.
// Cash less than the total is refused (decision 6): "ناقص" and the confirm button is disabled.
// The cart is kept on the device until saved or "امسح" (like the purchase screen); its sale id is kept with it,
// so the server saves it once even if it is sent twice.
// Block 04b: offline (known, or the request gets no answer in 10 seconds) the sale is kept on the device (outbox)
// and sent by sync.ts when the net is back; the products come from the device copy, stock minus this device's
// unsent sales. "منتج جديد" needs the net.
import { useEffect, useRef, useState } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { pieces, productCount } from '../../shared/plural.ts';
import { thumbText, type Product } from '../../shared/products.ts';
import { MAX_QTY } from '../../shared/stock.ts';
import type { SaleSaved } from '../../shared/sales.ts';
import { api, isOffline } from '../api.ts';
import { applyStock, getStatus, NO_COPY, queueSale, readCatalog, readOutbox, saveCatalog, StorageFullError, useStatus } from '../device.ts';
import { draftKey, useDraft } from '../draft.ts';
import { stockWithPending, type OutboxBody, type OutboxRecord } from '../offline.ts';
import { syncNow } from '../sync.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { count, errorText, newId, NoticeBox, StockBadge, type Notice } from '../ui.tsx';
import { NewProductForm, ProductPicker } from './InlineForms.tsx';

type Line = { id: string; productId: string; qty: string; price: string };

/** The cart as kept on the device. `cash` is used once typed or picked; until then it follows the total. */
type Draft = { id: string; lines: Line[]; cash: string; cashTouched: boolean; newProduct: boolean };

const blankDraft = (): Draft => ({ id: newId(), lines: [], cash: '', cashTouched: false, newProduct: false });

const parseQty = (q: string) => (/^\d+$/.test(q.trim()) ? Number(q.trim()) : null);

/** Piasters as typed pounds: 120000 → "1200", 120050 → "1200.50". */
const poundsText = (piasters: number) => (piasters % 100 === 0 ? String(piasters / 100) : (piasters / 100).toFixed(2));

/** "خلصان" for 0 or less, else "3 قطع". */
const stockText = (onHand: number) => (onHand <= 0 ? 'خلصان' : pieces(onHand));

/** Quick cash amounts: the total, then rounded up to 100, 500 and 1,000 pounds. */
function quickCash(total: number): number[] {
  const up = (step: number) => Math.ceil(total / step) * step;
  return [...new Set([total, up(10_000), up(50_000), up(100_000)])].filter((v) => v > 0).slice(0, 4);
}

export function Sell({ me }: { me: Me }) {
  const [draft, setDraft, clearDraft] = useDraft(draftKey('sale', me.id), blankDraft);
  const mayAddProducts = can(me, 'addProducts');
  const [prefill, setPrefill] = useState<string | undefined>(undefined);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const { online } = useStatus(); // also re-renders when the outbox changes (stock minus unsent sales)

  useEffect(() => {
    function show(list: Product[]) {
      setProducts(list);
      // "بيع" from a product page: add it once (a reload must not add it again).
      const start = new URLSearchParams(window.location.search).get('product');
      const first = start && list.find((x) => x.id === start);
      if (first) addLine(first, false);
      if (start) window.history.replaceState(null, '', '/sell');
    }
    function fromCopy() {
      const copy = readCatalog();
      if (copy) show(copy.products);
      else setLoadError(NO_COPY);
    }
    if (!getStatus().online) return fromCopy();
    api<{ products: Product[] }>('/api/products').then(
      (r) => {
        saveCatalog(r.products);
        show(r.products);
      },
      (err: unknown) => (isOffline(err) ? fromCopy() : setLoadError(errorText(err))),
    );
  }, []);

  /** Decision 4: the same product picked again adds 1 to its line; from "بيع" on a product page it is only shown. */
  function addLine(product: Product, addOne = true) {
    setNotice(null);
    setDraft((d) => {
      if (!d.lines.some((l) => l.productId === product.id)) {
        return { ...d, lines: [...d.lines, { id: newId(), productId: product.id, qty: '1', price: poundsText(product.defaultPrice) }] };
      }
      if (!addOne) return d;
      return { ...d, lines: d.lines.map((l) => (l.productId === product.id ? { ...l, qty: String((parseQty(l.qty) ?? 0) + 1) } : l)) };
    });
  }

  const update = (productId: string, c: Partial<Line>) => setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.productId === productId ? { ...l, ...c } : l)) }));
  const remove = (productId: string) => setDraft((d) => ({ ...d, lines: d.lines.filter((l) => l.productId !== productId) }));

  function openNewProduct(text: string) {
    setPrefill(text || undefined);
    setDraft((d) => ({ ...d, newProduct: true }));
  }

  function closeNewProduct() {
    setPrefill(undefined);
    setDraft((d) => ({ ...d, newProduct: false }));
  }

  function startOver() {
    if (!window.confirm('تمسح البيعة دي وتبدأ من الأول؟')) return;
    clearDraft();
    setNotice(null);
    setPrefill(undefined);
  }

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!products) return null;

  const shown = stockWithPending(products, readOutbox());
  const byId = new Map(shown.map((p) => [p.id, p]));
  const lines = draft.lines.flatMap((l) => {
    const product = byId.get(l.productId);
    return product ? [{ ...l, product }] : [];
  });
  const totals = lines.map((l) => (parseQty(l.qty) ?? 0) * (parsePounds(l.price) ?? 0));
  const total = totals.reduce((a, b) => a + b, 0);
  const pieceCount = lines.reduce((n, l) => n + (parseQty(l.qty) ?? 0), 0);
  const cash = draft.cashTouched ? parsePounds(draft.cash) : total;
  const change = cash === null ? null : cash - total;
  const short = change !== null && change < 0;
  const flagged = lines.some((l) => {
    const price = parsePounds(l.price);
    return (price !== null && price < l.product.defaultPrice) || (parseQty(l.qty) ?? 0) > l.product.onHand;
  });

  async function confirm() {
    if (sending.current) return; // a double tap sends once (the server also saves this id once)
    setNotice(null);
    if (lines.length === 0) return setNotice({ kind: 'bad', text: 'ضيف منتج واحد على الأقل.' });
    const body = [];
    for (const l of lines) {
      const qty = parseQty(l.qty);
      const unitPrice = parsePounds(l.price);
      if (qty === null || qty < 1 || qty > MAX_QTY) return setNotice({ kind: 'bad', text: `اكتب كمية ${l.product.name} (رقم صحيح من 1 وطالع).` });
      if (unitPrice === null) return setNotice({ kind: 'bad', text: `اكتب سعر القطعة لـ${l.product.name}.` });
      body.push({ id: l.id, productId: l.product.id, qty, unitPrice });
    }
    if (cash === null) return setNotice({ kind: 'bad', text: 'اكتب استلمت كام من الزبون، بالأرقام.' });
    if (cash < total) return setNotice({ kind: 'bad', text: `المبلغ ناقص ${formatMoney(total - cash)}.` });
    sending.current = true;
    setBusy(true);
    const sale: OutboxBody = { id: draft.id, createdAt: new Date().toISOString(), cashReceived: cash, lines: body };
    if (getStatus().online) {
      try {
        const saved = await api<SaleSaved>('/api/sales', { method: 'POST', body: sale, timeoutMs: 10_000 });
        applyStock(saved.products);
        clearDraft();
        navigate(`/sales/${saved.sale.id}?done=1`);
        return;
      } catch (err) {
        if (!isOffline(err)) {
          setNotice({ kind: 'bad', text: errorText(err) }); // the cart keeps its id: a retry can't save twice
          sending.current = false;
          setBusy(false);
          return;
        }
        // no answer: keep it on the device (if the server did save it, sending it again answers "saved before")
      }
    }
    const record: OutboxRecord = {
      id: sale.id,
      userId: me.id,
      userName: me.displayName,
      body: sale,
      show: Object.fromEntries(lines.map((l) => [l.product.id, { name: l.product.name, category: l.product.category, price: l.product.defaultPrice }])),
      status: 'waiting',
      tries: 0,
      lastTryAt: null,
    };
    try {
      queueSale(record);
    } catch (err) {
      setNotice({ kind: 'bad', text: err instanceof StorageFullError ? err.message : errorText(err) }); // the cart stays
      sending.current = false;
      setBusy(false);
      return;
    }
    clearDraft();
    navigate(`/sales/${sale.id}?done=1`);
    void syncNow();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>بيعة جديدة</h1>
          <p>دوّر أو امسح، وحط السعر اللي اتفقت عليه مع الزبون</p>
        </div>
      </div>
      <div className="split">
        <div className="stack">
          <ProductPicker
            products={shown}
            onPick={(p) => addLine(p)}
            onNew={mayAddProducts && online ? openNewProduct : undefined}
            missing={online ? undefined : 'مش على الجهاز ده. وصّل النت وجرّب تاني.'}
          />
          {draft.newProduct && mayAddProducts && online && (
            <NewProductForm
              key={prefill ?? ''}
              me={me}
              prefill={prefill}
              draft="sale-new-product"
              onCancel={closeNewProduct}
              onSaved={(p) => {
                setProducts((list) => (list && !list.some((x) => x.id === p.id) ? [...list, p] : list));
                closeNewProduct();
                addLine(p);
              }}
            />
          )}
          <div className="section-title">
            <h2>في السلة</h2>
            <span className="small muted">{lines.length ? productCount(lines.length) : ''}</span>
          </div>
          <section className="stack tight" aria-live="polite">
            {lines.length === 0 && <div className="empty">السلة فاضية. دوّر على منتج أو امسح الباركود.</div>}
            {lines.map((l, i) => (
              <CartLine key={l.productId} line={l} product={l.product} lineTotal={totals[i]!} onChange={(c) => update(l.productId, c)} onRemove={() => remove(l.productId)} />
            ))}
          </section>
        </div>

        <aside className="stack">
          <section className="card stack">
            <h2>الحساب</h2>
            <div>
              <div className="kv"><span className="k">عدد القطع</span><span className="v">{count(pieceCount)}</span></div>
              <div className="kv total"><span className="k">الإجمالي</span><span className="v">{formatMoney(total)}</span></div>
            </div>
            <div className="field">
              <label htmlFor="received">استلمت من الزبون (كاش)</label>
              <div className="with-unit">
                <input
                  className="input tnum"
                  id="received"
                  inputMode="decimal"
                  value={draft.cashTouched ? draft.cash : poundsText(total)}
                  onChange={(e) => setDraft((d) => ({ ...d, cash: e.target.value, cashTouched: true }))}
                />
                <span className="unit">ج.م.</span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {quickCash(total).map((v) => (
                  <button key={v} type="button" className="chip" onClick={() => setDraft((d) => ({ ...d, cash: poundsText(v), cashTouched: true }))}>
                    {formatAmount(v)}
                  </button>
                ))}
              </div>
            </div>
            <div className="kv">
              <span className="k">الباقي للزبون</span>
              <span className="v" style={short ? { color: 'var(--bad)' } : undefined}>
                {change === null ? '—' : short ? `ناقص ${formatMoney(-change)}` : formatMoney(change)}
              </span>
            </div>
            {flagged && (
              <div className="alert a-info"><Icon name="bell" size={18} /><span>فيه تنبيه في البيعة دي. هتتسجل عادي، وصاحب المحل هيشوفه في التنبيهات.</span></div>
            )}
            <div className="alert a-warn only-offline"><Icon name="wifioff" size={18} /><span>أنت أوفلاين. البيعة هتتحفظ على الجهاز وهتتبعت لوحدها أول ما النت يرجع.</span></div>
            {short && <div className="alert a-bad" role="alert"><Icon name="alert" size={18} /><span>المبلغ ناقص. خد الفلوس كاملة أو قلّل السعر.</span></div>}
            <NoticeBox notice={notice} />
            <button className="btn btn-primary btn-lg btn-block" type="button" disabled={busy || short || lines.length === 0} onClick={() => void confirm()}>
              {busy ? 'بنسجّل…' : 'سجّل البيعة'}
            </button>
            <p className="small muted">سعر البيع بتاع المنتج مش هيتغير بالبيعة دي.</p>
          </section>
          {lines.length > 0 && (
            <section className="card stack tight">
              <p className="small muted">السلة محفوظة على الجهاز ده لحد ما تسجّل البيعة، حتى لو خرجت من الصفحة أو قفلت الموبايل.</p>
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

function CartLine({ line, product: p, lineTotal, onChange, onRemove }: { line: Line; product: Product; lineTotal: number; onChange: (c: Partial<Line>) => void; onRemove: () => void }) {
  const qty = parseQty(line.qty);
  const price = line.price.trim() ? parsePounds(line.price) : null;
  const priceId = `price-${p.id}`;
  const below = price !== null && price < p.defaultPrice;
  const pastStock = qty !== null && qty > p.onHand;
  const step = (d: number) => onChange({ qty: String(Math.max(1, (qty ?? 0) + d)) });

  return (
    <article className="card stack tight">
      <div className="row between" style={{ flexWrap: 'nowrap' }}>
        <div className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
          <span className="thumb">{thumbText(p.name)}</span>
          <div style={{ minWidth: 0 }}>
            <div className="bold">{p.name}</div>
            <div className="small muted">
              {p.category && `${p.category} · `}في المحل <StockBadge onHand={p.onHand} />
            </div>
          </div>
        </div>
        <button className="icon-btn" type="button" aria-label={`شيل ${p.name} من السلة`} style={{ width: 40, height: 40 }} onClick={onRemove}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="grid g2" style={{ alignItems: 'end' }}>
        <div className="field">
          <span className="label">الكمية</span>
          <span className="stepper">
            <button type="button" aria-label="أقل" onClick={() => step(-1)}><Icon name="minus" size={18} /></button>
            <input type="number" min={1} inputMode="numeric" value={line.qty} onChange={(e) => onChange({ qty: e.target.value })} aria-label={`كمية ${p.name}`} />
            <button type="button" aria-label="أكتر" onClick={() => step(1)}><Icon name="plus" size={18} /></button>
          </span>
        </div>
        <div className="field">
          <label htmlFor={priceId}>سعر القطعة</label>
          <div className="with-unit">
            <input className={`input tnum${below ? ' warn' : ''}`} id={priceId} inputMode="decimal" value={line.price} onChange={(e) => onChange({ price: e.target.value })} />
            <span className="unit">ج.م.</span>
          </div>
        </div>
      </div>
      <div className="small muted">
        سعر البيع <b>{formatMoney(p.defaultPrice)}</b>
      </div>
      {line.price.trim() && price === null && <NoticeBox notice={{ kind: 'bad', text: 'اكتب السعر بالأرقام، زي 1100 أو 12.50.' }} />}
      {!line.price.trim() && <NoticeBox notice={{ kind: 'bad', text: 'اكتب سعر القطعة.' }} />}
      {qty === null && <NoticeBox notice={{ kind: 'bad', text: 'الكمية رقم صحيح من 1 وطالع.' }} />}
      {below && (
        <div className="alert a-warn">
          <Icon name="alert" size={18} />
          <span><b>السعر أقل من سعر البيع ({formatMoney(p.defaultPrice)}).</b> مش مشكلة، هنسجلها ونبلّغ صاحب المحل.</span>
        </div>
      )}
      {pastStock && (
        <div className="alert a-warn">
          <Icon name="alert" size={18} />
          <span><b>الكمية أكتر من اللي في السيستم ({stockText(p.onHand)}).</b> هنسجلها عادي، والمخزون هيبان بالسالب لحد الجرد.</span>
        </div>
      )}
      {price !== null && !below && !pastStock && (
        <div className="alert a-ok"><Icon name="check" size={18} /><span>السعر تمام.</span></div>
      )}
      <div className="kv" style={{ border: 0, paddingBottom: 0 }}>
        <span className="k">إجمالي المنتج</span>
        <span className="v">{formatMoney(lineTotal)}</span>
      </div>
    </article>
  );
}
