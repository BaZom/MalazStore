// mockups/purchase.html — who we bought from (required), the goods with the real cost per piece, and where
// the money came from. Users who may see costs get the last price and where it came from on each line;
// others type what they paid and see no earlier costs (owner decision 5). The confirm button works once:
// the screen's id makes the server save it once even if it is sent twice.
import { useEffect, useRef, useState } from 'react';
import { formatAmount, formatMoney, parsePounds } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { productCount } from '../../shared/plural.ts';
import { thumbText, type Product } from '../../shared/products.ts';
import { MAX_QTY } from '../../shared/stock.ts';
import { PAID_FROM_LABELS, type PaidFrom, type PurchaseView, type SupplierOption, type SupplierPrice } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { count, errorText, newId, NoticeBox, priceWhen, StockBadge, type Notice } from '../ui.tsx';
import { NewProductForm, ProductPicker, SupplierForm } from './InlineForms.tsx';

type Line = { product: Product; qty: string; cost: string };

const NEW_SUPPLIER = '__new__';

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
  const [id] = useState(newId);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [lastPrice, setLastPrice] = useState<Record<string, SupplierPrice | null>>({});
  const [paidFrom, setPaidFrom] = useState<PaidFrom>('outside');
  const [adding, setAdding] = useState<{ kind: 'supplier' } | { kind: 'product'; barcode: string } | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    Promise.all([api<{ products: Product[] }>('/api/products'), api<{ suppliers: (SupplierOption & { active?: boolean })[] }>('/api/suppliers')]).then(
      ([p, s]) => {
        setProducts(p.products);
        setSuppliers(s.suppliers.filter((x) => x.active !== false));
        const start = new URLSearchParams(window.location.search).get('product');
        const first = start && p.products.find((x) => x.id === start);
        if (first) addLine(first);
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  function addLine(product: Product) {
    setNotice(null);
    setHighlight(product.id);
    // Owner decision 9: the same product goes to its existing line.
    setLines((ls) => (ls.some((l) => l.product.id === product.id) ? ls.map((l) => (l.product.id === product.id ? { ...l, qty: String((parseQty(l.qty) ?? 0) + 1) } : l)) : [...ls, { product, qty: '1', cost: '' }]));
    if (costs && !(product.id in lastPrice)) {
      api<{ supplierPrices?: SupplierPrice[] }>(`/api/products/${product.id}`).then(
        (r) => setLastPrice((m) => ({ ...m, [product.id]: r.supplierPrices?.[0] ?? null })),
        () => {},
      );
    }
  }

  const update = (productId: string, change: Partial<Line>) => setLines((ls) => ls.map((l) => (l.product.id === productId ? { ...l, ...change } : l)));
  const remove = (productId: string) => setLines((ls) => ls.filter((l) => l.product.id !== productId));

  const totals = lines.map((l) => (parseQty(l.qty) ?? 0) * (parsePounds(l.cost) ?? 0));
  const total = totals.reduce((a, b) => a + b, 0);
  const pieceCount = lines.reduce((n, l) => n + (parseQty(l.qty) ?? 0), 0);
  const supplier = suppliers.find((s) => s.id === supplierId);

  async function confirm() {
    if (sending.current) return; // a double tap sends once (the server also saves this id once)
    setNotice(null);
    if (!supplier) return setNotice({ kind: 'bad', text: 'اختار اشترينا من مين الأول.' });
    if (lines.length === 0) return setNotice({ kind: 'bad', text: 'ضيف منتج واحد على الأقل.' });
    const body = [];
    for (const l of lines) {
      const qty = parseQty(l.qty);
      const unitCost = parsePounds(l.cost);
      if (qty === null || qty < 1 || qty > MAX_QTY) return setNotice({ kind: 'bad', text: `اكتب كمية ${l.product.name} (رقم صحيح من 1 وطالع).` });
      if (unitCost === null) return setNotice({ kind: 'bad', text: `اكتب سعر شراء القطعة لـ${l.product.name}.` });
      body.push({ productId: l.product.id, qty, unitCost });
    }
    sending.current = true;
    setBusy(true);
    try {
      const { purchase } = await api<{ purchase: PurchaseView }>('/api/purchases', { method: 'POST', body: { id, supplierId: supplier.id, paidFrom, lines: body } });
      navigate(`/purchases/${purchase.id}?done=1`);
      return;
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    sending.current = false;
    setBusy(false);
  }

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!products) return null;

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
              <label htmlFor="sup">اشترينا من مين؟ <span style={{ color: 'var(--tomato)' }}>*</span></label>
              <div className="row">
                <select
                  className="select input"
                  id="sup"
                  required
                  style={{ flex: '1 1 220px', minWidth: 0 }}
                  value={supplierId}
                  onChange={(e) => (e.target.value === NEW_SUPPLIER ? setAdding({ kind: 'supplier' }) : setSupplierId(e.target.value))}
                >
                  <option value="" disabled>اختار المورّد…</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.area ? `${s.name} · ${s.area}` : s.name}</option>
                  ))}
                  <option value={NEW_SUPPLIER}>+ ضيف مورّد جديد</option>
                </select>
                <button className="btn btn-outline btn-sm" type="button" style={{ minHeight: 48 }} onClick={() => setAdding({ kind: 'supplier' })}>
                  <Icon name="plus" size={18} />
                  مورّد جديد
                </button>
              </div>
              <span className="hint">المحل أو التاجر اللي جبنا منه البضاعة دي. الشراء الواحد بيبقى من مورّد واحد.</span>
            </div>
            {adding?.kind === 'supplier' && (
              <SupplierForm
                withArea={owner}
                onCancel={() => setAdding(null)}
                onSaved={(s) => {
                  setSuppliers((list) => [...list, s].sort((a, b) => a.name.localeCompare(b.name)));
                  setSupplierId(s.id);
                  setAdding(null);
                }}
              />
            )}
          </section>

          <ProductPicker products={products} onPick={addLine} onUnknownBarcode={can(me, 'addProducts') ? (barcode) => setAdding({ kind: 'product', barcode }) : undefined} />
          {adding?.kind === 'product' && (
            <NewProductForm
              barcode={adding.barcode}
              onCancel={() => setAdding(null)}
              onSaved={(p) => {
                setProducts((list) => (list && !list.some((x) => x.id === p.id) ? [...list, p] : list));
                addLine(p);
                setAdding(null);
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
              <div key={l.product.id}>
                {i > 0 && <div className="divider" />}
                <LineEditor
                  line={l}
                  lineTotal={totals[i]!}
                  costs={costs}
                  owner={owner}
                  last={lastPrice[l.product.id]}
                  highlight={highlight === l.product.id}
                  onChange={(change) => update(l.product.id, change)}
                  onRemove={() => remove(l.product.id)}
                />
              </div>
            ))}
          </section>

          <section className="card stack">
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack tight">
              <legend className="label" style={{ marginBottom: 8 }}>الفلوس اتدفعت منين؟</legend>
              <div className="grid g2">
                <label className="choice">
                  <input type="radio" name="paid" checked={paidFrom === 'outside'} onChange={() => setPaidFrom('outside')} />
                  <span>{PAID_FROM_LABELS.outside}<small>صاحب المحل دفع من جيبه</small></span>
                </label>
                <label className="choice">
                  <input type="radio" name="paid" checked={paidFrom === 'drawer'} onChange={() => setPaidFrom('drawer')} />
                  <span>{PAID_FROM_LABELS.drawer}<small>هتتخصم في قفل اليوم</small></span>
                </label>
              </div>
            </fieldset>
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>مراجعة الشراء</h2>
            <div className="kv"><span className="k">المورّد</span><span className="v">{supplier?.name ?? <span className="muted" style={{ fontWeight: 400 }}>لسه مختارتش</span>}</span></div>
            <div className="kv"><span className="k">عدد القطع</span><span className="v">{count(pieceCount)}</span></div>
            {lines.map((l) => (
              <div className="kv" key={l.product.id}>
                <span className="k">{l.product.name} بعد الشراء</span>
                <span className="v">{l.product.onHand} ← {count(l.product.onHand + (parseQty(l.qty) ?? 0))}</span>
              </div>
            ))}
            <div className="kv total"><span className="k">إجمالي الشراء</span><span className="v">{formatMoney(total)}</span></div>
            <NoticeBox notice={notice} />
            <button className="btn btn-primary btn-block btn-lg" type="button" style={{ marginTop: 14 }} disabled={busy} onClick={() => void confirm()}>
              {busy ? 'بنسجّل…' : 'أكّد الشراء'}
            </button>
            <p className="small muted" style={{ marginTop: 10, textAlign: 'center' }}>الزرار بيشتغل مرة واحدة بس، حتى لو اتداس مرتين.</p>
          </section>
          {can(me, 'addProducts') && (
            <button className="btn btn-ghost btn-block" type="button" onClick={() => setAdding({ kind: 'product', barcode: '' })}>
              <Icon name="plus" />
              منتج مش متسجل؟ ضيفه
            </button>
          )}
          {owner && (
            <a className="btn btn-ghost btn-block" href="/opening-stock">
              <Icon name="file" />
              الرصيد الافتتاحي (من الدفتر)
            </a>
          )}
        </aside>
      </div>
    </>
  );
}

function LineEditor({
  line,
  lineTotal,
  costs,
  owner,
  last,
  highlight,
  onChange,
  onRemove,
}: {
  line: Line;
  lineTotal: number;
  costs: boolean;
  owner: boolean;
  last: SupplierPrice | null | undefined;
  highlight: boolean;
  onChange: (change: Partial<Line>) => void;
  onRemove: () => void;
}) {
  const p = line.product;
  const qty = parseQty(line.qty);
  const cost = line.cost.trim() ? parsePounds(line.cost) : null;
  const costId = `cost-${p.id}`;
  const lastCost = p.lastCost ?? null;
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
    </div>
  );
}

/** For users who see costs: the last price and where it came from, and a warning when the cost reaches the selling prices. */
function CostNote({ product, cost, last, owner }: { product: Product; cost: number; last: SupplierPrice | null | undefined; owner: boolean }) {
  const lastCost = product.lastCost ?? null;
  const from = last?.supplierName ?? product.lastSupplierName ?? null;
  const history = owner && <> · <a href={`/products/${product.id}/history`}>تاريخ الأسعار</a></>;
  return (
    <>
      {lastCost === null ? (
        <div className="alert a-info"><Icon name="info" size={18} /><span>أول سعر شراء للمنتج ده. هيبدأ بيه تاريخ الأسعار.</span></div>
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
      {cost >= product.minPrice && (
        <div className="alert a-warn">
          <Icon name="alert" size={18} />
          <span>
            <b>سعر الشراء ده {cost >= product.defaultPrice ? `قد سعر البيع (${formatMoney(product.defaultPrice)}) أو أكتر` : `قد أقل سعر للبيع (${formatMoney(product.minPrice)}) أو أكتر`}.</b> راجع سعر البيع بعد الشراء.
          </span>
        </div>
      )}
    </>
  );
}
