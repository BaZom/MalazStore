// mockups/product-new.html — new product, and the edit form (name, second name, category; never prices).
// A similar name only warns. The barcode is made by the app when the product is saved (owner adjustments
// 2026-12-23: no barcode field, no minimum price). A new product being typed is kept on the device (owner
// review 2026-12-23) until it is saved or "امسح".
import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney, parsePounds } from '../../shared/money.ts';
import type { Me } from '../../shared/permissions.ts';
import { priceProblem, type Product } from '../../shared/products.ts';
import { api, ApiError } from '../api.ts';
import { draftKey, useDraft } from '../draft.ts';
import { Icon } from '../Icon.tsx';
import { navigate } from '../nav.ts';
import { errorText, NoticeBox, ProductRow, type Notice } from '../ui.tsx';

const NO_CATEGORY = '';
const NEW_CATEGORY = '__new__';

type Problem = { kind: 'similar'; products: Product[] } | null;

type Fields = { name: string; altName: string; price: string; category: string; newCategory: string };
const blankFields = (): Fields => ({ name: '', altName: '', price: '', category: NO_CATEGORY, newCategory: '' });

export function ProductForm({ me, id }: { me: Me; id?: string }) {
  const editing = id !== undefined;
  const [loaded, setLoaded] = useState(!editing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [current, setCurrent] = useState<Product | null>(null);
  const [categories, setCategories] = useState<string[]>([]);

  // A new product's draft comes back.
  const [fields, setFields, clearFields] = useDraft(editing ? null : draftKey('product-new', me.id), blankFields);
  const { name, altName, price, category, newCategory } = fields;
  const set = (change: Partial<Fields>) => setFields((f) => ({ ...f, ...change }));
  const setName = (name: string) => set({ name });
  const setAltName = (altName: string) => set({ altName });
  const setPrice = (price: string) => set({ price });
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
      const priceWrong = priceProblem(defaultPrice);
      if (priceWrong) return setNotice({ kind: 'bad', text: priceWrong });
      Object.assign(body, { defaultPrice });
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
          <p>{editing ? 'الاسم والاسم التاني والتصنيف. الأسعار بتتغير من صفحة تاريخ الأسعار.' : 'المنتج الجديد بيبدأ بصفر قطعة، والكمية بتدخل من الشراء. الباركود السيستم بيعمله لوحده.'}</p>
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
              <div className="field">
                <label htmlFor="price">سعر البيع</label>
                <div className="with-unit">
                  <input className="input tnum" id="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
                  <span className="unit">ج.م.</span>
                </div>
                <span className="hint">ده المرجع: لو حد باع أقل منه، البيعة بتتسجل وبيوصلك تنبيه. الباركود بيتعمل لوحده لما تحفظ، وتقدر تطبعه من صفحة المنتج.</span>
              </div>
            )}
            {editing && current && (
              <div className="card soft">
                <div className="kv"><span className="k">سعر البيع</span><span className="v">{formatMoney(current.defaultPrice)}</span></div>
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
        </aside>
      </form>
    </>
  );
}
