// Pieces of the purchase and opening-stock screens (block 03 decision 6): find a product by name or
// barcode (typed or camera), and small in-page forms for a new supplier or a new product, so the lines
// already entered are kept.
import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { parsePounds } from '../../shared/money.ts';
import { cleanBarcode, isValidBarcode, matchesSearch, pricesProblem, type Product } from '../../shared/products.ts';
import type { SupplierOption } from '../../shared/purchasing.ts';
import { api, ApiError } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';
import { Camera } from './Scan.tsx';

/** Search box with results; Enter picks an exact barcode or the only result. The camera button reads a barcode. */
export function ProductPicker({ products, onPick, onUnknownBarcode }: { products: Product[]; onPick: (p: Product) => void; onUnknownBarcode?: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const [camera, setCamera] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const found = useMemo(() => (query.trim() ? products.filter((p) => matchesSearch(p, query)).slice(0, 8) : []), [products, query]);

  function pick(p: Product) {
    onPick(p);
    setQuery('');
    setNotice(null);
  }

  function byBarcode(raw: string): boolean {
    const code = cleanBarcode(raw);
    const exact = products.find((p) => p.barcodes.includes(code));
    if (exact) pick(exact);
    return !!exact;
  }

  function unknown(code: string) {
    setNotice({ kind: 'bad', text: `الباركود ${code} مش متسجل على أي منتج عندنا.` });
    onUnknownBarcode?.(code);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (byBarcode(query)) return;
    if (found.length === 1) return pick(found[0]!);
    const code = cleanBarcode(query);
    if (found.length === 0 && /^\d{6,}$/.test(code)) unknown(code); // a scanner typing into the box
  }

  return (
    <div className="stack tight">
      <div className="searchbar" role="search">
        <label className="with-icon">
          <span className="sr-only">ضيف منتج</span>
          <Icon name="search" />
          <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} placeholder="ضيف منتج: اكتب الاسم أو الباركود" />
        </label>
        <button type="button" className="icon-btn dark" aria-label="امسح باركود" aria-pressed={camera} onClick={() => setCamera((on) => !on)}>
          <Icon name="barcode" />
        </button>
      </div>
      {camera && (
        <Camera
          active
          code={null}
          onCode={(raw) => {
            setCamera(false);
            const code = cleanBarcode(raw);
            if (!byBarcode(code)) unknown(code);
          }}
        />
      )}
      {found.map((p) => (
        <button key={p.id} type="button" className="prow" onClick={() => pick(p)} style={{ padding: 0, border: 0 }}>
          <ProductRow product={p} as="div" end={<span className="badge b-info">ضيف</span>} />
        </button>
      ))}
      {query.trim() && found.length === 0 && <p className="small muted">مفيش منتج بالاسم أو الباركود ده.</p>}
      <NoticeBox notice={notice} />
    </div>
  );
}

/** New supplier by name (and area, for the owner). */
export function SupplierForm({ withArea, onSaved, onCancel }: { withArea: boolean; onSaved: (s: SupplierOption) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setNotice(null);
    try {
      const { supplier } = await api<{ supplier: SupplierOption }>('/api/suppliers', { method: 'POST', body: withArea ? { name, area } : { name } });
      onSaved({ id: supplier.id, name: supplier.name, area: supplier.area });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
      setBusy(false);
    }
  }

  return (
    <form className="card soft stack tight" onSubmit={submit}>
      <h3>مورّد جديد</h3>
      <div className="field">
        <label htmlFor="new-sup">اسم المورّد</label>
        <input className="input" id="new-sup" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      {withArea && (
        <div className="field">
          <label htmlFor="new-sup-area">المنطقة <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span></label>
          <input className="input" id="new-sup-area" value={area} onChange={(e) => setArea(e.target.value)} />
        </div>
      )}
      <NoticeBox notice={notice} />
      <div className="row">
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>ضيف المورّد</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>إلغاء</button>
      </div>
      {!withArea && <span className="hint">صاحب المحل يقدر يكمّل بيانات المورّد بعدين.</span>}
    </form>
  );
}

type Problem = { kind: 'similar'; products: Product[] } | { kind: 'barcode'; message: string; product: Product } | null;

/** New product (name, barcode, prices), as the block 02 form: similar name warns, a taken barcode is refused. */
export function NewProductForm({ barcode: initialBarcode = '', onSaved, onCancel }: { barcode?: string; onSaved: (p: Product) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState(initialBarcode);
  const [price, setPrice] = useState('');
  const [min, setMin] = useState('');
  const [problem, setProblem] = useState<Problem>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function save(confirmSimilar: boolean) {
    setNotice(null);
    setProblem(null);
    const defaultPrice = parsePounds(price);
    const minPrice = parsePounds(min);
    const wrong = pricesProblem(defaultPrice, minPrice);
    if (wrong) return setNotice({ kind: 'bad', text: wrong });
    const code = cleanBarcode(barcode);
    if (code && !isValidBarcode(code)) return setNotice({ kind: 'bad', text: 'الباركود مش مظبوط: أرقام أو حروف إنجليزي من غير مسافات.' });
    setBusy(true);
    try {
      const { product } = await api<{ product: Product }>('/api/products', { method: 'POST', body: { name, defaultPrice, minPrice, barcodes: code ? [code] : [], confirmSimilar } });
      onSaved(product);
      return;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'similar_name') setProblem({ kind: 'similar', products: err.data.similar as Product[] });
      else if (err instanceof ApiError && err.code === 'barcode_taken') setProblem({ kind: 'barcode', message: err.message, product: err.data.product as Product });
      else setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    void save(false);
  }

  return (
    <form className="card soft stack tight" onSubmit={submit}>
      <h3>منتج جديد</h3>
      <div className="field">
        <label htmlFor="np-name">اسم المنتج</label>
        <input className="input" id="np-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div className="field">
        <label htmlFor="np-bc">الباركود <span className="muted" style={{ fontWeight: 400 }}>(لو موجود)</span></label>
        <input className="input" id="np-bc" inputMode="numeric" dir="ltr" style={{ textAlign: 'right' }} value={barcode} onChange={(e) => setBarcode(e.target.value)} />
      </div>
      <div className="grid g2">
        <div className="field">
          <label htmlFor="np-price">سعر البيع المعتاد</label>
          <div className="with-unit">
            <input className="input tnum" id="np-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="np-min">أقل سعر للبيع</label>
          <div className="with-unit">
            <input className="input tnum" id="np-min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
      </div>
      <span className="hint">الاسم التاني والتصنيف تقدر تضيفهم بعدين من صفحة المنتج.</span>
      <NoticeBox notice={notice} />
      {problem?.kind === 'similar' && (
        <div className="card sun stack tight">
          <b>منتج شبهه متسجل قبل كده</b>
          <p className="small" style={{ color: '#5C3F00' }}>نفس الاسم. غالباً ده نفس المنتج، حتى لو خلصان.</p>
          {problem.products.map((p) => (
            <button key={p.id} type="button" className="prow" style={{ padding: 0, border: 0 }} onClick={() => onSaved(p)}>
              <ProductRow product={p} as="div" end={<span className="badge b-info">استخدمه</span>} />
            </button>
          ))}
          <button className="btn btn-outline btn-sm" type="button" disabled={busy} onClick={() => void save(true)}>اعمل منتج مختلف</button>
        </div>
      )}
      {problem?.kind === 'barcode' && (
        <div className="stack tight">
          <NoticeBox notice={{ kind: 'bad', text: problem.message }} />
          <button type="button" className="prow" style={{ padding: 0, border: 0 }} onClick={() => onSaved(problem.product)}>
            <ProductRow product={problem.product} as="div" end={<span className="badge b-info">استخدمه</span>} />
          </button>
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>احفظ المنتج</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>إلغاء</button>
      </div>
    </form>
  );
}
