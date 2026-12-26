// mockups/product.html — stock, prices, the shop barcode with "اطبع الباركود", the latest stock movements
// (quantities only), "اشتري منه", "بيع", where we bought it (users who see costs) and (owner) the latest price
// changes. The product's full history arrives with block 05.
// Block 04b: offline, the basics come from the device copy (stock minus this device's unsent sales) and "بيع"
// works; movements, price history, edit, stickers and "اشتري منه" need the net.
import { useEffect, useState } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { pieces } from '../../shared/plural.ts';
import { thumbText, type PriceChange, type Product } from '../../shared/products.ts';
import { purchaseNumber, saleNumber } from '../../shared/stock.ts';
import { returnNumber } from '../../shared/returns.ts';
import { countNumber } from '../../shared/stock-counts.ts';
import type { ProductMovement, SupplierPrice } from '../../shared/purchasing.ts';
import { api, isOffline } from '../api.ts';
import { getStatus, readCatalog, readOutbox } from '../device.ts';
import { Icon, type IconName } from '../Icon.tsx';
import { stockWithPending } from '../offline.ts';
import { count, dayMonth, errorText, NoticeBox, priceWhen, productMeta, StockBadge, supplierInitials } from '../ui.tsx';
import { stickersPath } from './Stickers.tsx';

type Detail = { product: Product; movements: ProductMovement[]; supplierPrices?: SupplierPrice[]; history?: PriceChange[] };

const NEEDS_NET = 'محتاجة نت';

export function ProductPage({ me, id }: { me: Me; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [offline, setOffline] = useState(false); // shown from the device copy
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    function fromCopy() {
      const product = stockWithPending(readCatalog()?.products ?? [], readOutbox()).find((p) => p.id === id);
      if (!product) return setLoadError('المنتج ده مش على الجهاز ده. وصّل النت وجرّب تاني.');
      setOffline(true);
      setDetail({ product, movements: [] });
    }
    if (!getStatus().online) return fromCopy();
    api<Detail>(`/api/products/${id}`).then(setDetail, (err: unknown) => (isOffline(err) ? fromCopy() : setLoadError(errorText(err))));
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const { product, history, movements, supplierPrices } = detail;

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
          {offline && (me.role === 'owner' || can(me, 'addProducts')) && <span className="small muted">التعديل وتاريخ الأسعار: {NEEDS_NET}</span>}
          {me.role === 'owner' && !offline && (
            <a className="btn btn-ghost btn-sm" href={`/products/${product.id}/history`}>
              <Icon name="trend" size={18} />
              تاريخ الأسعار
            </a>
          )}
          {can(me, 'addProducts') && !offline && (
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
          {offline ? (
            <section className="card">
              <div className="card-head"><h2>آخر العمليات</h2></div>
              <div className="empty small"><Icon name="wifioff" size={16} /> {NEEDS_NET}</div>
              <div className="kv total"><span className="k">الرصيد على الجهاز ده</span><span className="v">{count(product.onHand)}</span></div>
            </section>
          ) : (
            <Movements me={me} product={product} movements={movements} />
          )}
        </div>
        <aside className="stack">
          {(can(me, 'purchase') || can(me, 'sell')) && (
            <section className="card">
              <h2 style={{ marginBottom: 12 }}>عايز تعمل إيه؟</h2>
              <div className="stack tight">
                {can(me, 'purchase') && !offline && (
                  <a className="btn btn-primary btn-block btn-lg" href={`/purchase?product=${product.id}`}>
                    <Icon name="box" />
                    اشتري منه
                  </a>
                )}
                {can(me, 'purchase') && offline && <p className="small muted">اشتري منه: {NEEDS_NET}</p>}
                {can(me, 'sell') && (
                  <>
                    <a className={`btn ${can(me, 'purchase') && !offline ? 'btn-outline' : 'btn-primary btn-lg'} btn-block`} href={`/sell?product=${product.id}`}>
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
          <Barcode product={product} offline={offline} />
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
      <div className="kv"><span className="k">سعر البيع</span><span className="v">{formatMoney(product.defaultPrice)}</span></div>
      {costs && product.lastCost != null && (
        <>
          <div className="kv"><span className="k">آخر سعر شراء</span><span className="v">{formatMoney(product.lastCost)}</span></div>
          <div className="kv"><span className="k">متوسط التكلفة</span><span className="v">{formatMoney(product.avgCost ?? 0)}</span></div>
        </>
      )}
      <p className="small muted" style={{ marginTop: 8 }}>
        سعر البيع هو المرجع: لو حد باع أقل منه، البيعة بتتسجل وبيوصل تنبيه لصاحب المحل.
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
            const number =
              m.purchaseNumber !== null
                ? purchaseNumber(m.purchaseNumber)
                : m.saleNumber !== null
                  ? saleNumber(m.saleNumber)
                  : m.returnNumber !== null
                    ? returnNumber(m.returnNumber)
                    : m.countNumber !== null
                      ? countNumber(m.countNumber)
                      : null;
            const href = m.purchaseId ? `/purchases/${m.purchaseId}` : m.countId ? `/stock-count/${m.countId}` : `/sales/${m.saleId}`;
            const mayOpen = me.role === 'owner' && m.returnId === null; // a return has no page of its own yet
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

/** The shop's own barcode (made by the app, never changed) and "اطبع الباركود" (anyone who sees products). */
function Barcode({ product, offline }: { product: Product; offline: boolean }) {
  return (
    <section className="card">
      <h2 style={{ marginBottom: 6 }}>الباركود</h2>
      {product.barcode ? (
        <>
          <div className="kv"><span className="k">باركود المحل</span><span className="v ltr">{product.barcode}</span></div>
          {offline ? (
            <p className="small muted" style={{ marginTop: 12 }}>طباعة الباركود: {NEEDS_NET}</p>
          ) : (
            <a className="btn btn-outline btn-block" style={{ marginTop: 12 }} href={stickersPath([product.id])}>
              <Icon name="barcode" />
              اطبع الباركود
            </a>
          )}
          <p className="small muted" style={{ marginTop: 8 }}>السيستم عمله للمنتج ده ومش بيتغير. اطبعه والزقه على المنتج.</p>
        </>
      ) : (
        <p className="small muted">المنتج ده لسه من غير باركود.</p>
      )}
    </section>
  );
}
