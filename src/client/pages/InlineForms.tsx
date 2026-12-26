// Pieces of the purchase and sell screens (block 03 decision 6): find a product by name or barcode (typed or
// camera), with "منتج جديد" beside the search and when nothing is found, and small in-page forms for a new
// supplier or a new product, so the lines already entered are kept. The new-product form is kept as a draft too.
// Owner adjustments 2026-12-23: an unknown code is not used ("مش متسجل"); a new product gets the shop's own
// barcode from the server; no minimum price.
import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { parsePounds } from '../../shared/money.ts';
import { cleanBarcode, matchesSearch, priceProblem, type Product } from '../../shared/products.ts';
import type { SupplierOption } from '../../shared/purchasing.ts';
import type { Me } from '../../shared/permissions.ts';
import { MAX_QTY } from '../../shared/stock.ts';
import { api, ApiError } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';
import { Camera } from './Scan.tsx';

/** Typed text that is a barcode rather than a name: digits only, 6 or more (as a scanner types them). */
export const looksLikeBarcode = (text: string) => /^\d{6,}$/.test(cleanBarcode(text));

/**
 * Search box with results; Enter picks an exact barcode or the only result. The camera button reads a
 * barcode. With `onNew` (users who may add products): "منتج جديد" beside the search, and the typed name
 * offered as a new product. An unknown barcode is not used: "مش متسجل" (+ "منتج جديد" with `onNew`).
 */
/** `missing`: what to say when nothing matches and no new product can be made here (offline: not on this device). */
export function ProductPicker({ products, onPick, onNew, missing = 'قول لصاحب المحل يضيفه.' }: { products: Product[]; onPick: (p: Product) => void; onNew?: (text: string) => void; missing?: string }) {
  const [query, setQuery] = useState('');
  const [camera, setCamera] = useState(false);
  const [unknownCode, setUnknownCode] = useState<string | null>(null);
  const found = useMemo(() => (query.trim() ? products.filter((p) => matchesSearch(p, query)).slice(0, 8) : []), [products, query]);

  function pick(p: Product) {
    onPick(p);
    setQuery('');
    setUnknownCode(null);
  }

  function byBarcode(raw: string): boolean {
    const code = cleanBarcode(raw);
    const exact = products.find((p) => p.barcode === code);
    if (exact) pick(exact);
    return !!exact;
  }

  function unknown(code: string) {
    setQuery('');
    setUnknownCode(code);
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
          <input className="input" type="search" value={query} onChange={(e) => { setQuery(e.target.value); setUnknownCode(null); }} onKeyDown={onKey} placeholder="ضيف منتج: اكتب الاسم أو الباركود" />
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
                  onNew(looksLikeBarcode(query) ? '' : query.trim()); // a code that isn't ours is not used
                  setQuery('');
                }}
              >
                ضيفه
              </button>
            </span>
          ) : (
            <span>مش لاقيينه. {missing}</span>
          )}
        </div>
      )}
      {unknownCode && (
        <div className="alert a-warn" role="alert">
          <Icon name="alert" size={18} />
          <span>
            <b>مش متسجل:</b> الباركود <span className="ltr">{unknownCode}</span> مش على أي منتج عندنا.{' '}
            {onNew ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setUnknownCode(null);
                  onNew('');
                }}
              >
                منتج جديد
              </button>
            ) : (
              missing
            )}
          </span>
        </div>
      )}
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

type Problem = { kind: 'similar'; products: Product[] } | null;

type ProductDraft = { name: string; price: string; qty?: string; cost?: string };
const blankProduct = (): ProductDraft => ({ name: '', price: '' });
/** In a purchase the form also asks what was bought (owner, 2026-12-26: "the price right away"). */
const blankPurchaseProduct = (): ProductDraft => ({ name: '', price: '', qty: '1', cost: '' });

/** What a purchase's new-product form hands over with the product: the line, complete. */
export type BoughtNow = { qty: string; cost: string };

/**
 * New product (name, selling price), as the block 02 form: a similar name warns; the server gives it the shop's
 * barcode. `prefill` (the searched name) starts a fresh form; without it, the form's draft comes back.
 * `draft`: the device draft's name (one per screen).
 * `purchase`: inside a purchase, the same form also asks the quantity and the purchase cost per piece, so the
 * purchase line is complete in one step (owner, 2026-12-26); they are handed to onSaved, not saved with the product.
 */
export function NewProductForm({
  me,
  prefill,
  draft = 'purchase-new-product',
  purchase = false,
  onSaved,
  onCancel,
}: {
  me: Me;
  prefill?: string;
  draft?: string;
  purchase?: boolean;
  onSaved: (p: Product, bought?: BoughtNow) => void;
  onCancel: () => void;
}) {
  const blank = purchase ? blankPurchaseProduct : blankProduct;
  const fresh = prefill && !looksLikeBarcode(prefill) ? { ...blank(), name: prefill } : undefined;
  const [form, setForm, clearForm] = useDraft(draftKey(draft, me.id), blank, fresh);
  const { name, price } = form;
  const qtyText = form.qty ?? '1';
  const costText = form.cost ?? '';
  const set = (change: Partial<ProductDraft>) => setForm((f) => ({ ...f, ...change }));
  const [problem, setProblem] = useState<Problem>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  /** The quantity and cost typed in a purchase, checked like the purchase line checks them; a message if wrong. */
  function boughtProblem(): string | null {
    if (!purchase) return null;
    const qty = /^\d+$/.test(qtyText.trim()) ? Number(qtyText.trim()) : null;
    if (qty === null || qty < 1 || qty > MAX_QTY) return 'اكتب الكمية اللي اشتريناها (رقم صحيح من 1 وطالع).';
    if (parsePounds(costText) === null) return 'اكتب سعر شراء القطعة بالأرقام، زي 950 أو 12.50.';
    return null;
  }
  const bought = (): BoughtNow | undefined => (purchase ? { qty: qtyText.trim(), cost: costText.trim() } : undefined);

  async function save(confirmSimilar: boolean) {
    setNotice(null);
    setProblem(null);
    const defaultPrice = parsePounds(price);
    const wrong = priceProblem(defaultPrice) ?? boughtProblem();
    if (wrong) return setNotice({ kind: 'bad', text: wrong });
    setBusy(true);
    try {
      const { product } = await api<{ product: Product }>('/api/products', { method: 'POST', body: { name, defaultPrice, confirmSimilar } });
      const line = bought();
      clearForm();
      onSaved(product, line);
      return;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'similar_name') setProblem({ kind: 'similar', products: err.data.similar as Product[] });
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
    const line = bought();
    clearForm();
    onSaved(p, line);
  }

  function discard() {
    if ((name || price || costText) && !window.confirm('تمسح المنتج الجديد ده؟')) return;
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
      {purchase && (
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ width: 110 }}>
            <label htmlFor="np-qty">الكمية</label>
            <input className="input tnum" id="np-qty" type="number" min={1} inputMode="numeric" value={qtyText} onChange={(e) => set({ qty: e.target.value })} required />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 150 }}>
            <label htmlFor="np-cost">سعر شراء القطعة</label>
            <div className="with-unit">
              <input className="input tnum" id="np-cost" inputMode="decimal" value={costText} onChange={(e) => set({ cost: e.target.value })} autoFocus={!!name} required />
              <span className="unit">ج.م.</span>
            </div>
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="np-price">سعر البيع</label>
        <div className="with-unit">
          <input className="input tnum" id="np-price" inputMode="decimal" value={price} onChange={(e) => set({ price: e.target.value })} autoFocus={!!name && !purchase} required />
          <span className="unit">ج.م.</span>
        </div>
      </div>
      <span className="hint">الباركود السيستم بيعمله لوحده، وتقدر تطبعه من صفحة المنتج. الاسم التاني والتصنيف تضيفهم بعدين من صفحة المنتج.</span>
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
      <div className="row">
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>احفظ المنتج</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={discard}>امسح</button>
      </div>
    </form>
  );
}
