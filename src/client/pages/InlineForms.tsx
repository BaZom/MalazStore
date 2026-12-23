// Pieces of the purchase screen (block 03 decision 6): find a product by name or barcode (typed or camera),
// with "منتج جديد" beside the search and when nothing is found, and small in-page forms for a new supplier or
// a new product, so the lines already entered are kept. The new-product form is kept as a draft too.
import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { parsePounds } from '../../shared/money.ts';
import { cleanBarcode, isValidBarcode, matchesSearch, pricesProblem, type Product } from '../../shared/products.ts';
import type { SupplierOption } from '../../shared/purchasing.ts';
import type { Me } from '../../shared/permissions.ts';
import { api, ApiError } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';
import { Camera } from './Scan.tsx';

/** Typed text that is a barcode rather than a name: digits only, 6 or more (as a scanner types them). */
export const looksLikeBarcode = (text: string) => /^\d{6,}$/.test(cleanBarcode(text));

/**
 * Search box with results; Enter picks an exact barcode or the only result. The camera button reads a
 * barcode. With `onNew` (users who may add products): "منتج جديد" beside the search, and the typed text or
 * an unknown barcode offered as a new product.
 */
export function ProductPicker({ products, onPick, onNew }: { products: Product[]; onPick: (p: Product) => void; onNew?: (text: string) => void }) {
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
    setNotice({ kind: 'bad', text: `الباركود ${code} مش متسجل على أي منتج عندنا.${onNew ? '' : ' قول لصاحب المحل يضيفه.'}` });
    if (onNew) {
      setQuery('');
      onNew(code);
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (byBarcode(query)) return;
    if (found.length === 1) return pick(found[0]!);
    const code = cleanBarcode(query);
    if (found.length === 0 && looksLikeBarcode(code)) unknown(code); // a scanner typing into the box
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
        {onNew && (
          <button type="button" className="btn btn-outline btn-sm" style={{ minHeight: 48, whiteSpace: 'nowrap' }} onClick={() => onNew('')}>
            <Icon name="plus" size={18} />
            منتج جديد
          </button>
        )}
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
      {query.trim() && found.length === 0 && (
        <div className="alert a-info">
          <Icon name="info" size={18} />
          {onNew ? (
            <span>
              مش لاقيينه. منتج جديد؟{' '}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onNew(query.trim());
                  setQuery('');
                }}
              >
                ضيفه
              </button>
            </span>
          ) : (
            <span>مش لاقيينه. قول لصاحب المحل يضيفه.</span>
          )}
        </div>
      )}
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

type ProductDraft = { name: string; barcode: string; price: string; min: string };
const blankProduct = (): ProductDraft => ({ name: '', barcode: '', price: '', min: '' });

/**
 * New product (name, barcode, prices), as the block 02 form: similar name warns, a taken barcode is refused.
 * `prefill` (the searched text or an unknown barcode) starts a fresh form; without it, the form's draft comes back.
 */
export function NewProductForm({ me, prefill, onSaved, onCancel }: { me: Me; prefill?: string; onSaved: (p: Product) => void; onCancel: () => void }) {
  const fresh = prefill ? { ...blankProduct(), ...(looksLikeBarcode(prefill) ? { barcode: cleanBarcode(prefill) } : { name: prefill }) } : undefined;
  const [form, setForm, clearForm] = useDraft(draftKey('purchase-new-product', me.id), blankProduct, fresh);
  const { name, barcode, price, min } = form;
  const set = (change: Partial<ProductDraft>) => setForm((f) => ({ ...f, ...change }));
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
      clearForm();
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

  /** An existing product picked instead: this form is done. */
  function use(p: Product) {
    clearForm();
    onSaved(p);
  }

  function discard() {
    if ((name || barcode || price || min) && !window.confirm('تمسح المنتج الجديد ده؟')) return;
    clearForm();
    onCancel();
  }

  return (
    <form className="card soft stack tight" onSubmit={submit}>
      <h3>منتج جديد</h3>
      <div className="field">
        <label htmlFor="np-name">اسم المنتج</label>
        <input className="input" id="np-name" value={name} onChange={(e) => set({ name: e.target.value })} autoFocus={!name} required />
      </div>
      <div className="field">
        <label htmlFor="np-bc">الباركود <span className="muted" style={{ fontWeight: 400 }}>(لو موجود)</span></label>
        <input className="input" id="np-bc" inputMode="numeric" dir="ltr" style={{ textAlign: 'right' }} value={barcode} onChange={(e) => set({ barcode: e.target.value })} />
      </div>
      <div className="grid g2">
        <div className="field">
          <label htmlFor="np-price">سعر البيع المعتاد</label>
          <div className="with-unit">
            <input className="input tnum" id="np-price" inputMode="decimal" value={price} onChange={(e) => set({ price: e.target.value })} autoFocus={!!name} required />
            <span className="unit">ج.م.</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="np-min">أقل سعر للبيع</label>
          <div className="with-unit">
            <input className="input tnum" id="np-min" inputMode="decimal" value={min} onChange={(e) => set({ min: e.target.value })} required />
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
            <button key={p.id} type="button" className="prow" style={{ padding: 0, border: 0 }} onClick={() => use(p)}>
              <ProductRow product={p} as="div" end={<span className="badge b-info">استخدمه</span>} />
            </button>
          ))}
          <button className="btn btn-outline btn-sm" type="button" disabled={busy} onClick={() => void save(true)}>اعمل منتج مختلف</button>
        </div>
      )}
      {problem?.kind === 'barcode' && (
        <div className="stack tight">
          <NoticeBox notice={{ kind: 'bad', text: problem.message }} />
          <button type="button" className="prow" style={{ padding: 0, border: 0 }} onClick={() => use(problem.product)}>
            <ProductRow product={problem.product} as="div" end={<span className="badge b-info">استخدمه</span>} />
          </button>
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>احفظ المنتج</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={discard}>امسح</button>
      </div>
    </form>
  );
}
