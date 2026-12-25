// mockups/products.html — the whole list, searched on the device (name, second name, any barcode), with
// stock filters (block 03 decision 11: قليل = 1–3 pieces). Cost and last supplier: users who see costs only.
// "اطبع الباركود" opens the stickers page with the products shown (one sticker per piece in the shop).
// Block 04b: offline, the list comes from the device copy (stock minus this device's unsent sales, no costs),
// with when it was taken; refresh and stickers need the net.
import { useEffect, useMemo, useState } from 'react';
import { formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { pieces, productCount } from '../../shared/plural.ts';
import { matchesSearch, thumbText, type Product } from '../../shared/products.ts';
import { STOCK_LEVEL_LABELS, stockLevel, type StockLevel } from '../../shared/stock.ts';
import { api, isOffline } from '../api.ts';
import { NO_COPY, readCatalog, readOutbox, saveCatalog, useStatus } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { stockWithPending } from '../offline.ts';
import { errorText, NoticeBox, StockBadge, timeWhen, useLoadOnReturn } from '../ui.tsx';
import { stickersPath } from './Stickers.tsx';

const FILTERS: (StockLevel | 'all')[] = ['all', 'ok', 'low', 'out'];
const FILTER_TITLES: Record<StockLevel, string> = { ok: 'المنتجات المتوفرة', low: 'المنتجات اللي قربت تخلص', out: 'المنتجات الخلصانة' };

/** What the owner sees as "cost": the average cost once there is one, else the last purchase price. */
function costOf(p: Product): number | null {
  if (p.avgCost) return p.avgCost;
  return p.lastCost ?? null;
}

export function Products({ me }: { me: Me }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StockLevel | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [copyAt, setCopyAt] = useState<string | null>(null); // offline: when the device copy was taken
  const { online } = useStatus();

  function fromCopy() {
    const copy = readCatalog();
    if (!copy) return setLoadError(NO_COPY);
    setProducts(stockWithPending(copy.products, readOutbox()));
    setCopyAt(copy.at);
    setLoadError(null);
  }

  // Loads the whole list. Also behind the refresh button, to show products added on another phone
  // since this screen opened; the search text and filter stay as they are.
  function load() {
    setRefreshing(true);
    api<{ products: Product[] }>('/api/products')
      .then(
        (r) => {
          saveCatalog(r.products);
          setProducts(r.products);
          setCopyAt(null);
          setLoadError(null);
        },
        (err: unknown) => (isOffline(err) ? fromCopy() : setLoadError(errorText(err))),
      )
      .finally(() => setRefreshing(false));
  }

  useLoadOnReturn(load);
  useEffect(() => {
    if (online && copyAt) load(); // the net is back: the server's list again
  }, [online]);

  const matching = useMemo(() => (products ?? []).filter((p) => matchesSearch(p, query)), [products, query]);
  const found = filter === 'all' ? matching : matching.filter((p) => stockLevel(p.onHand) === filter);
  const counts = (level: StockLevel | 'all') => (level === 'all' ? matching.length : matching.filter((p) => stockLevel(p.onHand) === level).length);
  const inShop = (products ?? []).reduce((n, p) => n + Math.max(p.onHand, 0), 0);
  const showCost = can(me, 'viewCosts');
  const offlineList = copyAt !== null; // the device copy has no costs: "—"
  const searching = query.trim() !== '';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>المنتجات</h1>
          <p>{products ? (products.length ? `${productCount(products.length)} · ${inShop ? pieces(inShop) : '0 قطعة'} في المحل` : 'لسه مفيش منتجات') : ' '}</p>
          {copyAt && <p className="small muted"><Icon name="wifioff" size={14} /> من غير نت · آخر تحديث {timeWhen(copyAt)}</p>}
        </div>
        <div className="actions">
          {found.length > 0 && online && !offlineList && (
            <a className="btn btn-outline" href={stickersPath(found.map((p) => p.id), 'stock')} title="اطبع ملصقات الباركود للمنتجات اللي ظاهرة">
              <Icon name="barcode" />
              اطبع الباركود
            </a>
          )}
          {can(me, 'addProducts') && (
            <a className="btn btn-primary" href="/products/new">
              <Icon name="plus" />
              منتج جديد
            </a>
          )}
        </div>
      </div>

      <div className="stack">
        <form className="searchbar" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="with-icon">
            <span className="sr-only">دوّر على منتج</span>
            <Icon name="search" />
            <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="دوّر باسم المنتج أو الباركود" />
          </label>
          <button type="button" className="icon-btn" onClick={load} disabled={refreshing || !online} aria-label="حدّث القايمة" title="حدّث القايمة">
            <Icon name="refresh" />
          </button>
          <a className="icon-btn dark" href="/scan" aria-label="امسح باركود">
            <Icon name="barcode" />
          </a>
        </form>

        {products && products.length > 0 && (
          <div className="chips" role="group" aria-label="فلتر">
            {FILTERS.map((f) => (
              <button key={f} type="button" className={`chip${filter === f ? ' on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'الكل' : STOCK_LEVEL_LABELS[f]} <span className="c">{counts(f)}</span>
              </button>
            ))}
          </div>
        )}

        {loadError && <NoticeBox notice={{ kind: 'bad', text: loadError }} />}

        {products && (
          <section className="card">
            <div className="card-head">
              <h2>{searching ? `نتيجة البحث عن "${query.trim()}"` : filter === 'all' ? 'كل المنتجات' : FILTER_TITLES[filter]}</h2>
              <span className="small muted">{found.length ? productCount(found.length) : ''}</span>
            </div>
            {found.length === 0 ? (
              <div className="empty">
                {searching ? 'مفيش منتج بالاسم أو الباركود ده.' : products.length ? 'مفيش منتجات هنا.' : 'لسه مفيش منتجات.'}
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
                      {showCost && <th>آخر مورّد</th>}
                      <th className="n">في المحل</th>
                      {me.role === 'owner' && <th><span className="sr-only">تاريخ الأسعار</span></th>}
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
                            {p.barcode ? <span className="ltr small">{p.barcode}</span> : <span className="small muted">—</span>}
                          </td>
                          <td className="n" data-label="سعر البيع">{formatMoney(p.defaultPrice)}</td>
                          {showCost && <td className="n" data-label="التكلفة">{cost === null || offlineList ? '—' : formatMoney(cost)}</td>}
                          {showCost && (
                            <td data-label="آخر مورّد">
                              {p.lastSupplierName && p.lastSupplierId ? (
                                me.role === 'owner' ? (
                                  <a href={`/suppliers?id=${p.lastSupplierId}`} style={{ color: 'inherit', textDecoration: 'none' }}>{p.lastSupplierName}</a>
                                ) : (
                                  p.lastSupplierName
                                )
                              ) : (
                                <span className="small muted">—</span>
                              )}
                            </td>
                          )}
                          <td className="n" data-label="في المحل"><StockBadge onHand={p.onHand} /></td>
                          {me.role === 'owner' && (
                            <td data-label="الأسعار">
                              <a className="icon-btn" href={`/products/${p.id}/history`} aria-label={`تاريخ أسعار ${p.name}`} title="تاريخ الأسعار" style={{ width: 40, height: 40 }}>
                                <Icon name="trend" size={18} />
                              </a>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {searching && found.some((p) => p.onHand <= 0) && (
              <div className="alert a-info" style={{ marginTop: 12 }}>
                <Icon name="info" size={18} />
                <span>المنتج الخلصان لسه موجود. لما تشتري منه تاني استخدم نفس المنتج، من غير ما تعمل واحد جديد.</span>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
