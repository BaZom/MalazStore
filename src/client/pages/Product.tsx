// mockups/product.html — prices, barcodes and (owner) the latest price changes.
// Stock, last operations, suppliers and buy/sell buttons arrive with blocks 03–05.
import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { cleanBarcode, isValidBarcode, thumbText, type PriceChange, type Product } from '../../shared/products.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { dayMonth, errorText, NoticeBox, productMeta, type Notice } from '../ui.tsx';

type Detail = { product: Product; history?: PriceChange[] };

export function ProductPage({ me, id }: { me: Me; id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api<Detail>(`/api/products/${id}`).then(setDetail, (err: unknown) => setLoadError(errorText(err)));
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!detail) return null;
  const { product, history } = detail;
  const setProduct = (p: Product) => setDetail((d) => d && { ...d, product: p });

  return (
    <div className="stack">
      <section className="card row" style={{ gap: 16, alignItems: 'center' }}>
        <span className="thumb lg">{thumbText(product.name)}</span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1>{product.name}</h1>
          <p className="muted">{productMeta(product)}</p>
        </div>
        {can(me, 'addProducts') && (
          <div className="actions">
            <a className="btn btn-ghost btn-sm" href={`/products/${product.id}/edit`}>
              <Icon name="edit" size={18} />
              تعديل
            </a>
          </div>
        )}
      </section>

      <div className="split">
        <div className="stack">
          <Prices product={product} />
          {history && <HistoryCard product={product} history={history} />}
        </div>
        <aside className="stack">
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
