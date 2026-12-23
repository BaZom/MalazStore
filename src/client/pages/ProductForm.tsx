// mockups/product-new.html — new product, and the edit form (name, second name, category; never prices).
// A similar name only warns; a barcode already on another product is refused. A new product being typed is
// kept on the device (owner review 2026-12-23) until it is saved or "امسح".
import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney, parsePounds } from '../../shared/money.ts';
import type { Me } from '../../shared/permissions.ts';
import { cleanBarcode, isValidBarcode, pricesProblem, type Product } from '../../shared/products.ts';
import { api, ApiError } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';

const NO_CATEGORY = '';
const NEW_CATEGORY = '__new__';

type Problem = { kind: 'similar'; products: Product[] } | { kind: 'barcode'; message: string; product: Product } | null;

type Fields = { name: string; altName: string; barcode: string; price: string; min: string; category: string; newCategory: string };
const blankFields = (): Fields => ({ name: '', altName: '', barcode: '', price: '', min: '', category: NO_CATEGORY, newCategory: '' });

export function ProductForm({ me, id }: { me: Me; id?: string }) {
  const editing = id !== undefined;
  const [loaded, setLoaded] = useState(!editing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [current, setCurrent] = useState<Product | null>(null);
  const [categories, setCategories] = useState<string[]>([]);

  // A barcode handed over by the scanner starts a fresh form; otherwise a new product's draft comes back.
  const scanned = editing ? null : new URLSearchParams(window.location.search).get('barcode');
  const [fields, setFields, clearFields] = useDraft(editing ? null : draftKey('product-new', me.id), blankFields, scanned ? { ...blankFields(), barcode: scanned } : undefined);
  const { name, altName, barcode, price, min, category, newCategory } = fields;
  const set = (change: Partial<Fields>) => setFields((f) => ({ ...f, ...change }));
  const setName = (name: string) => set({ name });
  const setAltName = (altName: string) => set({ altName });
  const setBarcode = (barcode: string) => set({ barcode });
  const setPrice = (price: string) => set({ price });
  const setMin = (min: string) => set({ min });
  const setCategory = (category: string) => set({ category });
  const setNewCategory = (newCategory: string) => set({ newCategory });

  const [problem, setProblem] = useState<Problem>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ categories: string[] }>('/api/products/categories').then(
      (r) => setCategories(r.categories),
      () => {}, // the list only helps; a new category can still be typed
    );
    if (!id) return;
    api<{ product: Product }>(`/api/products/${id}`).then(
      ({ product }) => {
        setCurrent(product);
        set({ name: product.name, altName: product.altName ?? '', category: product.category ?? NO_CATEGORY });
        setLoaded(true);
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, [id]);

  function chosenCategory(): string {
    return category === NEW_CATEGORY ? newCategory : category;
  }

  async function save(confirmSimilar: boolean) {
    setNotice(null);
    setProblem(null);
    const body: Record<string, unknown> = { name, altName, category: chosenCategory(), confirmSimilar };

    if (!editing) {
      const defaultPrice = parsePounds(price);
      const minPrice = parsePounds(min);
      const pricesWrong = pricesProblem(defaultPrice, minPrice);
      if (pricesWrong) return setNotice({ kind: 'bad', text: pricesWrong });
      const code = cleanBarcode(barcode);
      if (code && !isValidBarcode(code)) return setNotice({ kind: 'bad', text: 'الباركود مش مظبوط: أرقام أو حروف إنجليزي من غير مسافات.' });
      Object.assign(body, { defaultPrice, minPrice, barcodes: code ? [code] : [] });
    }

    setBusy(true);
    try {
      const { product } = editing
        ? await api<{ product: Product }>(`/api/products/${id}`, { method: 'PATCH', body })
        : await api<{ product: Product }>('/api/products', { method: 'POST', body });
      clearFields();
      navigate(`/products/${product.id}`);
      return;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'similar_name') {
        setProblem({ kind: 'similar', products: err.data.similar as Product[] });
      } else if (err instanceof ApiError && err.code === 'barcode_taken') {
        setProblem({ kind: 'barcode', message: err.message, product: err.data.product as Product });
      } else {
        setNotice({ kind: 'bad', text: errorText(err) });
      }
    }
    setBusy(false);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(false);
  }

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!loaded) return null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{editing ? `تعديل ${current?.name ?? ''}` : 'منتج جديد'}</h1>
          <p>{editing ? 'الاسم والاسم التاني والتصنيف. الأسعار بتتغير من صفحة تاريخ الأسعار.' : 'المنتج الجديد بيبدأ بصفر قطعة، والكمية بتدخل من الشراء'}</p>
        </div>
      </div>
      <form className="split" onSubmit={submit}>
        <div className="stack">
          <section className="card stack">
            <div className="field">
              <label htmlFor="name">اسم المنتج</label>
              <input className="input" id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="alt">
                اسم تاني <span className="muted" style={{ fontWeight: 400 }}>(اختياري · عربي أو إنجليزي، البحث بيلاقيه)</span>
              </label>
              <input className="input" id="alt" value={altName} onChange={(e) => setAltName(e.target.value)} />
            </div>
            {!editing && (
              <>
                <div className="field">
                  <label htmlFor="bc">
                    الباركود <span className="muted" style={{ fontWeight: 400 }}>(لو موجود)</span>
                  </label>
                  <input
                    className={`input${problem?.kind === 'barcode' ? ' warn' : ''}`}
                    id="bc"
                    inputMode="numeric"
                    dir="ltr"
                    style={{ textAlign: 'right' }}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                  />
                  <span className="hint">تقدر تضيف باركود تاني بعدين من صفحة المنتج.</span>
                </div>
                <div className="grid g2">
                  <div className="field">
                    <label htmlFor="price">سعر البيع المعتاد</label>
                    <div className="with-unit">
                      <input className="input tnum" id="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
                      <span className="unit">ج.م.</span>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="min">أقل سعر للبيع</label>
                    <div className="with-unit">
                      <input className="input tnum" id="min" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} required />
                      <span className="unit">ج.م.</span>
                    </div>
                  </div>
                </div>
                <p className="hint">أقل سعر مش بيمنع البيع: لو حد باع أقل منه، البيعة بتتسجل وبيوصلك تنبيه.</p>
              </>
            )}
            {editing && current && (
              <div className="card soft">
                <div className="kv"><span className="k">سعر البيع المعتاد</span><span className="v">{formatMoney(current.defaultPrice)}</span></div>
                <div className="kv"><span className="k">أقل سعر للبيع</span><span className="v">{formatMoney(current.minPrice)}</span></div>
                <p className="small muted" style={{ marginTop: 6 }}>
                  {me.role === 'owner' ? (
                    <>
                      الأسعار بتتغير مع السبب من <a href={`/products/${current.id}/history`}>صفحة تاريخ الأسعار</a>.
                    </>
                  ) : (
                    'الأسعار بيغيّرها صاحب المحل بس.'
                  )}
                </p>
              </div>
            )}
            <div className="field">
              <label htmlFor="cat">
                التصنيف <span className="muted" style={{ fontWeight: 400 }}>(اختياري)</span>
              </label>
              <select className="select" id="cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value={NO_CATEGORY}>من غير تصنيف</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value={NEW_CATEGORY}>تصنيف جديد…</option>
              </select>
            </div>
            {category === NEW_CATEGORY && (
              <div className="field">
                <label htmlFor="new-cat">اسم التصنيف الجديد</label>
                <input className="input" id="new-cat" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} autoFocus required />
              </div>
            )}
            <NoticeBox notice={notice} />
            <div className="row">
              <button className="btn btn-primary" type="submit" disabled={busy}>{editing ? 'احفظ التعديل' : 'احفظ المنتج'}</button>
              {editing ? (
                <a className="btn btn-ghost" href={`/products/${id}`}>إلغاء</a>
              ) : (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    if (window.confirm('تمسح المنتج الجديد ده؟ اللي كتبته هيتمسح.')) {
                      clearFields();
                      navigate('/products');
                    }
                  }}
                >
                  امسح
                </button>
              )}
            </div>
          </section>
        </div>

        <aside className="stack">
          {problem?.kind === 'similar' && (
            <section className="card sun stack tight">
              <div className="row">
                <span style={{ color: '#7A5300' }}><Icon name="alert" /></span>
                <h2>منتج شبهه متسجل قبل كده</h2>
              </div>
              <p className="small" style={{ color: '#5C3F00' }}>نفس الاسم. غالباً ده نفس المنتج، حتى لو خلصان.</p>
              {problem.products.map((p) => (
                <ProductRow key={p.id} product={p} />
              ))}
              <a className="btn btn-primary btn-block" href={`/products/${problem.products[0]!.id}`}>استخدم المنتج الموجود</a>
              <button className="btn btn-outline btn-block" type="button" disabled={busy} onClick={() => void save(true)}>اعمل منتج مختلف</button>
            </section>
          )}
          {problem?.kind === 'barcode' && (
            <>
              <div className="alert a-bad" role="alert">
                <Icon name="x" size={18} />
                <span><b>{problem.message}</b></span>
              </div>
              <ProductRow product={problem.product} />
              <a className="btn btn-primary btn-block" href={`/products/${problem.product.id}`}>استخدم المنتج الموجود</a>
            </>
          )}
        </aside>
      </form>
    </>
  );
}
