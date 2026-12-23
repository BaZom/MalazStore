// mockups/product.html — stock, prices, barcodes, the latest stock movements (quantities only), "اشتري منه",
// "بيع", where we bought it (users who see costs) and (owner) the latest price changes. The product's full
// history arrives with block 05.
import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { pieces } from '../../shared/plural.ts';
import { cleanBarcode, isValidBarcode, thumbText, type PriceChange, type Product } from '../../shared/products.ts';
import { purchaseNumber, saleNumber } from '../../shared/stock.ts';
import type { ProductMovement, SupplierPrice } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../Icon.tsx';
import { count, dayMonth, errorText, NoticeBox, priceWhen, productMeta, StockBadge, supplierInitials, type Notice } from '../ui.tsx';

type Detail = { product: Product; movements: ProductMovement[]; supplierPrices?: SupplierPrice[]; history?: PriceChange[] };

export function ProductPage({ me, id }: { me: Me; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api<Detail>(`/api/products/${id}`).then(setDetail, (err: unknown) => setLoadError(errorText(err)));
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const { product, history, movements, supplierPrices } = detail;
  const setProduct = (p: Product) => setDetail((d) => d && { ...d, product: p });

  return (
    <div className="stack">
      <section className="card row" style={{ gap: 16, alignItems: 'center' }}>
        <span className="thumb lg">{thumbText(product.name)}</span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1>{product.name}</h1>
          <p className="muted">{productMeta(product)}</p>
        </div>
        <div className="actions">
          <StockBadge onHand={product.onHand} long style={{ fontSize: 14, padding: '6px 14px' }} />
          {me.role === 'owner' && (
            <a className="btn btn-ghost btn-sm" href={`/products/${product.id}/history`}>
              <Icon name="trend" size={18} />
              تاريخ الأسعار
            </a>
          )}
          {can(me, 'addProducts') && (
            <a className="btn btn-ghost btn-sm" href={`/products/${product.id}/edit`}>
              <Icon name="edit" size={18} />
              تعديل
            </a>
          )}
        </div>
      </section>

      <div className="split">
        <div className="stack">
          <Prices product={product} />
          {history && <HistoryCard product={product} history={history} />}
          <Movements me={me} product={product} movements={movements} />
        </div>
        <aside className="stack">
          {(can(me, 'purchase') || can(me, 'sell')) && (
            <section className="card">
              <h2 style={{ marginBottom: 12 }}>عايز تعمل إيه؟</h2>
              <div className="stack tight">
                {can(me, 'purchase') && (
                  <a className="btn btn-primary btn-block btn-lg" href={`/purchase?product=${product.id}`}>
                    <Icon name="box" />
                    اشتري منه
                  </a>
                )}
                {can(me, 'sell') && (
                  <>
                    <a className={`btn ${can(me, 'purchase') ? 'btn-outline' : 'btn-primary btn-lg'} btn-block`} href={`/sell?product=${product.id}`}>
                      <Icon name="cart" />
                      بيع
                    </a>
                    {product.onHand <= 0 && (
                      <div className="alert a-warn">
                        <Icon name="alert" size={18} />
                        <span>الرصيد صفر. تقدر تبيع عادي، بس البيعة هتتعلّم وتوصل تنبيه لصاحب المحل عشان يراجع الجرد.</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
          {supplierPrices && <BoughtFrom me={me} prices={supplierPrices} />}
          <Barcodes me={me} product={product} onChange={setProduct} />
        </aside>
      </div>
    </div>
  );
}

function Prices({ product }: { product: Product }) {
  const costs = product.lastCost !== undefined; // only sent to users who may see costs
  return (
    <section className="card">
      <h2 style={{ marginBottom: 6 }}>الأسعار</h2>
      <div className="kv"><span className="k">سعر البيع المعتاد</span><span className="v">{formatMoney(product.defaultPrice)}</span></div>
      <div className="kv"><span className="k">أقل سعر للبيع</span><span className="v">{formatMoney(product.minPrice)}</span></div>
      {costs && product.lastCost != null && (
        <>
          <div className="kv"><span className="k">آخر سعر شراء</span><span className="v">{formatMoney(product.lastCost)}</span></div>
          <div className="kv"><span className="k">متوسط التكلفة</span><span className="v">{formatMoney(product.avgCost ?? 0)}</span></div>
        </>
      )}
      <p className="small muted" style={{ marginTop: 8 }}>
        أقل سعر مش بيمنع البيع: لو حد باع أقل منه، البيعة بتتسجل وبيوصل تنبيه لصاحب المحل.
        {costs && ' التكلفة وسعر الشراء بيظهروا لصاحب المحل بس.'}
      </p>
    </section>
  );
}

/** The latest few price changes, newest first; the full list and chart are on the history page. */
function HistoryCard({ product, history }: { product: Product; history: PriceChange[] }) {
  const firstOf = new Set(['cost', 'sell'].map((kind) => history.find((h) => h.kind === kind)?.id));
  const latest = [...history].reverse().slice(0, 4);
  return (
    <section className="card">
      <div className="card-head">
        <h2>تاريخ الأسعار</h2>
        <a href={`/products/${product.id}/history`} className="small" style={{ textDecoration: 'none' }}>التاريخ كله والرسم</a>
      </div>
      {latest.length === 0 ? (
        <div className="empty small">لسه مفيش أسعار متسجلة.</div>
      ) : (
        <div className="timeline">
          {latest.map((h) => (
            <div className="tl-item" key={h.id}>
              <span className={`tl-dot ${h.kind === 'cost' ? 'buy' : 'sale'}`}><Icon name={h.kind === 'cost' ? 'box' : 'tag'} size={18} /></span>
              <div style={{ flex: 1 }}>
                <div className="bold">{h.kind === 'cost' ? 'سعر الشراء' : 'سعر البيع'} {formatMoney(h.price)}</div>
                <div className="small muted">
                  {dayMonth(h.createdAt)}
                  {h.kind === 'sell' && h.minPrice !== null && ` · أقل سعر ${formatMoney(h.minPrice)}`}
                  {h.supplierName && ` · من ${h.supplierName}`}
                  {h.reason && ` · ${h.reason}`}
                </div>
              </div>
              {firstOf.has(h.id) && <span className="badge b-info">أول سعر</span>}
            </div>
          ))}
        </div>
      )}
      <p className="small muted" style={{ marginTop: 8 }}>أي تغيير في سعر الشراء أو سعر البيع بيتسجل هنا بالتاريخ والسبب، والقديم مش بيتمسح.</p>
    </section>
  );
}

const MOVEMENT: Record<ProductMovement['kind'], { label: string; icon: IconName; dot: string }> = {
  // Rows from the opening-stock screen that was removed (owner review 2026-12-23).
  opening: { label: 'رصيد افتتاحي', icon: 'clipboard', dot: 'count' },
  opening_fix: { label: 'تصحيح الرصيد الافتتاحي', icon: 'edit', dot: 'count' },
  purchase: { label: 'شراء', icon: 'box', dot: 'buy' },
  purchase_cancel: { label: 'إلغاء شراء', icon: 'x', dot: 'ret' },
  sale: { label: 'بيع', icon: 'cart', dot: 'sale' },
  return: { label: 'مرتجع', icon: 'back', dot: 'ret' },
  adjustment: { label: 'تعديل جرد', icon: 'clipboard', dot: 'count' },
};

const signed = (n: number) => (n > 0 ? `+${pieces(n)}` : `−${pieces(-n)}`);

/** "آخر العمليات": the latest stock movements, quantities only. */
function Movements({ me, product, movements }: { me: Me; product: Product; movements: ProductMovement[] }) {
  return (
    <section className="card">
      <div className="card-head"><h2>آخر العمليات</h2></div>
      {movements.length === 0 ? (
        <div className="empty small">لسه مفيش حركة على المنتج ده. الكمية بتدخل من الشراء (واللي كان في المحل قبل السيستم: شراء بتاريخه القديم).</div>
      ) : (
        <div className="timeline">
          {movements.map((m) => {
            const look = MOVEMENT[m.kind];
            const number = m.purchaseNumber !== null ? purchaseNumber(m.purchaseNumber) : m.saleNumber !== null ? saleNumber(m.saleNumber) : null;
            const href = m.purchaseId ? `/purchases/${m.purchaseId}` : `/sales/${m.saleId}`;
            const mayOpen = me.role === 'owner';
            return (
              <div className="tl-item" key={m.id}>
                <span className={`tl-dot ${look.dot}`}><Icon name={look.icon} size={18} /></span>
                <div style={{ flex: 1 }}>
                  <div className="bold">
                    {look.label}
                    {number && (
                      <>
                        {' '}
                        {mayOpen ? <a className="ltr" href={href}>{number}</a> : <span className="ltr">{number}</span>}
                      </>
                    )}
                  </div>
                  <div className="small muted">
                    {dayMonth(m.at)} · {m.byName}
                  </div>
                </div>
                <div className="bold">{signed(m.qty)}</div>
              </div>
            );
          })}
        </div>
      )}
      <div className="kv total"><span className="k">الرصيد دلوقتي</span><span className="v">{count(product.onHand)}</span></div>
    </section>
  );
}

/** "اشتريناه منين؟": the latest price at each supplier (users who see costs). */
function BoughtFrom({ me, prices }: { me: Me; prices: SupplierPrice[] }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>اشتريناه منين؟</h2>
        {me.role === 'owner' && <a href="/suppliers" className="small" style={{ textDecoration: 'none' }}>المورّدين</a>}
      </div>
      {prices.length === 0 ? (
        <p className="small muted">لسه ماشترناش المنتج ده.</p>
      ) : (
        <div className="stack tight">
          {prices.map((p, i) => (
            <div className="prow" style={{ border: 0, padding: 0 }} key={p.supplierId ?? 'none'}>
              <span className="avatar" style={{ width: 44, height: 44, background: 'var(--info-s)' }}>{p.supplierName ? supplierInitials(p.supplierName) : '؟'}</span>
              <span className="info">
                <span className="name">{p.supplierName ?? 'مش فاكر'}</span>
                <br />
                <span className="meta">{[p.area, `آخر مرة ${priceWhen(p)}`].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="end">
                <span className="price">{formatMoney(p.price)}</span>
                <span className="small muted">{i === 0 ? 'آخر سعر' : 'سعره عنده'}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {prices.length === 1 && <p className="small muted" style={{ marginTop: 10 }}>لما تشتري من مورّد تاني، هيظهر هنا جنبه بسعره عشان تقارن.</p>}
    </section>
  );
}

function Barcodes({ me, product, onChange }: { me: Me; product: Product; onChange: (p: Product) => void }) {
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const mayAdd = can(me, 'addProducts');
  const mayRemove = me.role === 'owner';

  async function send(method: 'POST' | 'DELETE', barcode: string, done: string) {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ product: Product }>(`/api/products/${product.id}/barcodes`, { method, body: { barcode } });
      onChange(r.product);
      setNotice({ kind: 'ok', text: done });
      if (method === 'POST') setCode('');
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const barcode = cleanBarcode(code);
    if (!isValidBarcode(barcode)) return setNotice({ kind: 'bad', text: 'اكتب الباركود: أرقام أو حروف إنجليزي من غير مسافات.' });
    void send('POST', barcode, 'الباركود اتضاف.');
  }

  function remove(barcode: string) {
    if (!window.confirm(`تشيل الباركود ${barcode} من المنتج ده؟`)) return;
    void send('DELETE', barcode, 'الباركود اتشال.');
  }

  return (
    <section className="card">
      <h2 style={{ marginBottom: 6 }}>الباركود</h2>
      {product.barcodes.length === 0 ? (
        <p className="small muted">المنتج ده لسه من غير باركود.</p>
      ) : (
        product.barcodes.map((b) => (
          <div className="kv" key={b}>
            <span className="ltr bold">{b}</span>
            {mayRemove && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => remove(b)} aria-label={`شيل الباركود ${b}`}>
                <Icon name="x" size={16} />
                شيل
              </button>
            )}
          </div>
        ))
      )}
      {mayAdd && (
        <form className="stack tight" style={{ marginTop: 12 }} onSubmit={add}>
          <label className="label" htmlFor="new-barcode">ضيف باركود تاني</label>
          <div className="searchbar">
            <input className="input" id="new-barcode" inputMode="numeric" dir="ltr" style={{ textAlign: 'right' }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="4210201437963" />
            <button className="btn btn-outline" type="submit" disabled={busy}>ضيف</button>
          </div>
          <span className="hint">نفس المنتج ممكن يكون ليه أكتر من باركود (كل مورّد وباركوده).</span>
        </form>
      )}
      {notice && <div style={{ marginTop: 10 }}><NoticeBox notice={notice} /></div>}
    </section>
  );
}
