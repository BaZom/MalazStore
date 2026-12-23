// mockups/sale-done.html — the saved sale: number, who sold it and when, the lines with the agreed prices,
// cash received, change and what's left in the shop. Flagged lines (below the selling price, past stock) are marked.
// Users who may see costs also get the cost of the goods sold.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { thumbText } from '../../shared/products.ts';
import { saleNumber } from '../../shared/stock.ts';
import type { SaleView } from '../../shared/sales.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { count, errorText, NoticeBox, StockBadge, timeWhen } from '../ui.tsx';

export function SaleDone({ id }: { id: string }) {
  const [sale, setSale] = useState<SaleView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fresh = new URLSearchParams(window.location.search).has('done');

  useEffect(() => {
    api<{ sale: SaleView }>(`/api/sales/${id}`).then(
      (r) => setSale(r.sale),
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!sale) return null;
  const number = saleNumber(sale.number);
  const totalPieces = sale.lines.reduce((n, l) => n + l.qty, 0);
  const flagged = sale.lines.some((l) => l.belowListPrice || l.stockWentNegative);

  return (
    <div className="stack">
      <div className="card done">
        <span className="check"><Icon name="check" size={44} /></span>
        <h1>{fresh ? 'تمام! البيعة اتسجلت' : `بيعة ${number}`}</h1>
        <p className="muted">
          بيعة رقم <span className="ltr">{number}</span> · باسم {sale.createdByName} · {timeWhen(sale.createdAt)}
        </p>
        {fresh && <div className="alert a-ok"><Icon name="check" size={18} /><span>اتبعتت للسيستم والمخزون اتحدّث.</span></div>}
        {flagged && <div className="alert a-info"><Icon name="bell" size={18} /><span>فيه تنبيه في البيعة دي. اتسجلت عادي، وصاحب المحل هيشوفه.</span></div>}
      </div>

      <section className="card">
        {sale.lines.map((l, i) => (
          <div key={l.id}>
            {i > 0 && <div className="divider" style={{ margin: '10px 0' }} />}
            <div className="prow" style={{ border: 0, padding: 0 }}>
              <span className="thumb">{thumbText(l.productName)}</span>
              <span className="info">
                <a className="name" href={`/products/${l.productId}`} style={{ color: 'inherit', textDecoration: 'none' }}>{l.productName}</a>
                <br />
                <span className="meta">
                  {l.category && `${l.category} · `}
                  <span className="ltr">{l.qty} × {formatAmount(l.unitPrice)}</span>
                </span>
              </span>
              <span className="end">
                <span className="price">{formatMoney(l.qty * l.unitPrice)}</span>
                {l.belowListPrice && <span className="badge b-low">أقل من سعر البيع</span>}
                {l.stockWentNegative && <span className="badge b-low">أكتر من المخزون</span>}
              </span>
            </div>
          </div>
        ))}
        <div className="divider" style={{ margin: '14px 0 4px' }} />
        <div className="kv"><span className="k">الكمية</span><span className="v">{count(totalPieces)}</span></div>
        <div className="kv"><span className="k">استلمت كاش</span><span className="v">{formatMoney(sale.cashReceived)}</span></div>
        <div className="kv"><span className="k">الباقي للزبون</span><span className="v">{formatMoney(sale.cashReceived - sale.total)}</span></div>
        {sale.lines.map((l) => (
          <div className="kv" key={l.id}>
            <span className="k">فاضل في المحل{sale.lines.length > 1 ? ` (${l.productName})` : ''}</span>
            <span className="v"><StockBadge onHand={l.onHand} long={l.onHand <= 0} /></span>
          </div>
        ))}
        {sale.costTotal !== undefined && (
          <div className="kv"><span className="k">تكلفة البضاعة دي</span><span className="v">{formatMoney(sale.costTotal)}</span></div>
        )}
        <div className="kv total"><span className="k">الإجمالي</span><span className="v">{formatMoney(sale.total)}</span></div>
      </section>

      <div className="grid g2">
        <a className="btn btn-primary btn-lg" href="/sell"><Icon name="cart" />بيعة جديدة</a>
        <a className="btn btn-outline btn-lg" href="/">الرئيسية</a>
      </div>
    </div>
  );
}
