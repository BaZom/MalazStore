// mockups/products.html — the whole list, searched on the device (name, second name, any barcode).
// Stock, stock filters and the supplier column arrive with blocks 03–05 (owner decision 11: no fake zeros).
import { useEffect, useMemo, useState } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { productCount } from '../../shared/plural.ts';
import { matchesSearch, thumbText, type Product } from '../../shared/products.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { errorText, NoticeBox } from '../ui.tsx';

/** What the owner sees as "cost": the average cost once there is one, else the last purchase price. */
function costOf(p: Product): number | null {
  if (p.avgCost) return p.avgCost;
  return p.lastCost ?? null;
}

export function Products({ me }: { me: Me }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    api<{ products: Product[] }>('/api/products').then(
      (r) => setProducts(r.products),
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  const found = useMemo(() => (products ?? []).filter((p) => matchesSearch(p, query)), [products, query]);
  const showCost = can(me, 'viewCosts');
  const searching = query.trim() !== '';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>المنتجات</h1>
          <p>{products ? (products.length ? `${productCount(products.length)} في الكتالوج` : 'لسه مفيش منتجات') : ' '}</p>
        </div>
        {can(me, 'addProducts') && (
          <div className="actions">
            <a className="btn btn-primary" href="/products/new">
              <Icon name="plus" />
              منتج جديد
            </a>
          </div>
        )}
      </div>

      <div className="stack">
        <form className="searchbar" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="with-icon">
            <span className="sr-only">دوّر على منتج</span>
            <Icon name="search" />
            <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="دوّر باسم المنتج أو الباركود" />
          </label>
          <a className="icon-btn dark" href="/scan" aria-label="امسح باركود">
            <Icon name="barcode" />
          </a>
        </form>

        {loadError && <NoticeBox notice={{ kind: 'bad', text: loadError }} />}

        {products && (
          <section className="card">
            <div className="card-head">
              <h2>{searching ? `نتيجة البحث عن "${query.trim()}"` : 'كل المنتجات'}</h2>
              <span className="small muted">{found.length ? productCount(found.length) : ''}</span>
            </div>
            {found.length === 0 ? (
              <div className="empty">
                {searching ? 'مفيش منتج بالاسم أو الباركود ده.' : 'لسه مفيش منتجات.'}
                {can(me, 'addProducts') && (
                  <>
                    {' '}
                    <a href="/products/new">اعمل منتج جديد</a>
                  </>
                )}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="t rt">
                  <thead>
                    <tr>
                      <th>المنتج</th>
                      <th>الباركود</th>
                      <th className="n">سعر البيع</th>
                      {showCost && <th className="n">التكلفة</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {found.map((p) => {
                      const cost = costOf(p);
                      return (
                        <tr key={p.id}>
                          <td className="main">
                            <a className="cell-prod rowlink" href={`/products/${p.id}`}>
                              <span className="thumb">{thumbText(p.name)}</span>
                              <span>
                                {p.name}
                                {p.altName && (
                                  <>
                                    <br />
                                    <span className="small muted" style={{ fontWeight: 400 }}>{p.altName}</span>
                                  </>
                                )}
                              </span>
                            </a>
                          </td>
                          <td data-label="الباركود">
                            {p.barcodes.length ? (
                              <span className="ltr small">
                                {p.barcodes[0]}
                                {p.barcodes.length > 1 && ` +${p.barcodes.length - 1}`}
                              </span>
                            ) : (
                              <span className="small muted">—</span>
                            )}
                          </td>
                          <td className="n" data-label="سعر البيع">{formatMoney(p.defaultPrice)}</td>
                          {showCost && <td className="n" data-label="التكلفة">{cost === null ? '—' : formatMoney(cost)}</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
