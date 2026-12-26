// mockups/sale-done.html — the saved sale: number, who sold it and when, the lines with the agreed prices,
// cash received, change and what's left in the shop. Flagged lines (below the selling price, past stock) are marked.
// Users who may see costs also get the cost of the goods sold.
// Block 04b: a sale still on the device (outbox) is shown from what was kept: no S-number until it is sent, the
// prices as sold, a refused one in red with the server's message. Once sent, the server's view replaces it.
// Receipts (owner, 2026-12-26): a button opens the printable receipt (never printed automatically).
// Block 05: "مرتجع" opens the return screen for this sale (users with "يسجّل مرتجع"; not for a sale still on the device).
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { thumbText } from '../../shared/products.ts';
import { saleNumber } from '../../shared/stock.ts';
import type { SaleView } from '../../shared/sales.ts';
import { api, isOffline } from '../api.ts';
import { readCatalog, readOutbox, readQueued, useStatus } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { RETURN_PATH } from '../nav.ts';
import { recordTotal, stockWithPending, type OutboxRecord } from '../offline.ts';
import { count, errorText, NoticeBox, StockBadge, timeWhen } from '../ui.tsx';

export function SaleDone({ me, id }: { me: Me; id: string }) {
  const [sale, setSale] = useState<SaleView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fresh = new URLSearchParams(window.location.search).has('done');
  const { version } = useStatus(); // the outbox changed (e.g. this sale was just sent)
  const queued = readQueued(id);

  useEffect(() => {
    if (queued) return;
    api<{ sale: SaleView }>(`/api/sales/${id}`).then(
      (r) => {
        setSale(r.sale);
        setLoadError(null);
      },
      (err: unknown) => setLoadError(isOffline(err) ? 'البيعة دي مش على الجهاز ده، وعرضها محتاج نت. وصّل النت وجرّب تاني.' : errorText(err)),
    );
  }, [id, !queued, version]); // loads again once the sale has left the device

  if (queued) return <QueuedSale record={queued} fresh={fresh} />;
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

      <div className={can(me, 'return') ? 'grid g2' : undefined}>
        <a className="btn btn-outline btn-lg btn-block" href={receiptPath(sale.id, fresh)}><Icon name="file" />اطبع الإيصال</a>
        {can(me, 'return') && <a className="btn btn-outline btn-lg btn-block" href={`${RETURN_PATH}?sale=${sale.id}`}><Icon name="ret" />مرتجع</a>}
      </div>
      <div className="grid g2">
        <a className="btn btn-primary btn-lg" href="/sell"><Icon name="cart" />بيعة جديدة</a>
        <a className="btn btn-outline btn-lg" href="/">الرئيسية</a>
      </div>
    </div>
  );
}

/** Receipts decisions 4–5: just sold (?done=1) → the original; the sale opened later → a reprint marked "نسخة". */
const receiptPath = (id: string, fresh: boolean) => `/sales/${id}/receipt${fresh ? '' : '?copy=1'}`;

/** A sale still on this device (block 04b). */
function QueuedSale({ record, fresh }: { record: OutboxRecord; fresh: boolean }) {
  const stock = new Map(stockWithPending(readCatalog()?.products ?? [], readOutbox()).map((p) => [p.id, p.onHand]));
  const lines = record.body.lines.map((l) => ({ ...l, ...(record.show[l.productId] ?? { name: '—', category: null, price: l.unitPrice }) }));
  const total = recordTotal(record);
  const totalPieces = lines.reduce((n, l) => n + l.qty, 0);
  const refused = record.status === 'refused';

  return (
    <div className="stack">
      <div className="card done">
        <span className="check"><Icon name={refused ? 'alert' : 'check'} size={44} /></span>
        <h1>{refused ? 'البيعة دي ماتسجلتش في السيستم' : fresh ? 'تمام! البيعة اتسجلت' : 'بيعة على الجهاز ده'}</h1>
        <p className="muted">الرقم هيظهر لما تتبعت · باسم {record.userName} · {timeWhen(record.body.createdAt)}</p>
        {refused ? (
          <div className="alert a-bad" role="alert"><Icon name="alert" size={18} /><span>{record.error ?? 'السيستم رفضها.'} افتح الرئيسية وجرّب تبعتها تاني.</span></div>
        ) : (
          <div className="alert a-warn"><Icon name="wifioff" size={18} /><span>اتحفظت على الجهاز. هتتبعت لوحدها أول ما النت يرجع، متقلقش.</span></div>
        )}
      </div>

      <section className="card">
        {lines.map((l, i) => (
          <div key={l.id}>
            {i > 0 && <div className="divider" style={{ margin: '10px 0' }} />}
            <div className="prow" style={{ border: 0, padding: 0 }}>
              <span className="thumb">{thumbText(l.name)}</span>
              <span className="info">
                <a className="name" href={`/products/${l.productId}`} style={{ color: 'inherit', textDecoration: 'none' }}>{l.name}</a>
                <br />
                <span className="meta">
                  {l.category && `${l.category} · `}
                  <span className="ltr">{l.qty} × {formatAmount(l.unitPrice)}</span>
                </span>
              </span>
              <span className="end">
                <span className="price">{formatMoney(l.qty * l.unitPrice)}</span>
                {l.unitPrice < l.price && <span className="badge b-low">أقل من سعر البيع</span>}
              </span>
            </div>
          </div>
        ))}
        <div className="divider" style={{ margin: '14px 0 4px' }} />
        <div className="kv"><span className="k">الكمية</span><span className="v">{count(totalPieces)}</span></div>
        <div className="kv"><span className="k">استلمت كاش</span><span className="v">{formatMoney(record.body.cashReceived)}</span></div>
        <div className="kv"><span className="k">الباقي للزبون</span><span className="v">{formatMoney(record.body.cashReceived - total)}</span></div>
        {lines.map((l) =>
          stock.has(l.productId) ? (
            <div className="kv" key={l.id}>
              <span className="k">فاضل في المحل{lines.length > 1 ? ` (${l.name})` : ''}</span>
              <span className="v"><StockBadge onHand={stock.get(l.productId)!} long={stock.get(l.productId)! <= 0} /></span>
            </div>
          ) : null,
        )}
        <div className="kv total"><span className="k">الإجمالي</span><span className="v">{formatMoney(total)}</span></div>
      </section>

      {!refused && <a className="btn btn-outline btn-lg" href={receiptPath(record.id, fresh)}><Icon name="file" />اطبع الإيصال</a>}
      <div className="grid g2">
        <a className="btn btn-primary btn-lg" href="/sell"><Icon name="cart" />بيعة جديدة</a>
        <a className="btn btn-outline btn-lg" href="/">الرئيسية</a>
      </div>
    </div>
  );
}
