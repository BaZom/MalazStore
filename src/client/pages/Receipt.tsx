// Receipts (owner, 2026-12-26; no mockup): a sale's receipt, printed from the browser on an 80 mm thermal roll
// or at the top of an A4 sheet. Shop name and logo, address and phone (when set), the sale number S-… with its
// Code 128 barcode, date and time, seller, the lines at the price paid (never list price, costs or flags), total,
// cash received, change and the footer. Opened with ?copy=1 (a reprint from the sale's page) it says "نسخة".
// A sale still on the device has no number yet: no barcode, "الرقم هيظهر لما تتبعت". Never printed automatically.
import { useEffect, useState } from 'react';
import { code128Bars } from '../../shared/barcode.ts';
import { formatMoney, formatAmount } from '../../shared/money.ts';
import { pieces } from '../../shared/plural.ts';
import type { SaleView } from '../../shared/sales.ts';
import { SHOP } from '../../shared/shop.ts';
import { saleNumber } from '../../shared/stock.ts';
import { api, isOffline } from '../api.ts';
import { readQueued, useStatus } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { recordTotal, type OutboxRecord } from '../offline.ts';
import { errorText, NoticeBox } from '../ui.tsx';

/** Only what the customer may see. */
type ReceiptData = {
  number: number | null; // null: still on this device
  createdAt: string;
  seller: string;
  lines: { key: string; name: string; qty: number; unitPrice: number }[];
  total: number;
  cashReceived: number;
};

const fromSale = (s: SaleView): ReceiptData => ({
  number: s.number,
  createdAt: s.createdAt,
  seller: s.createdByName,
  lines: s.lines.map((l) => ({ key: l.id, name: l.productName, qty: l.qty, unitPrice: l.unitPrice })),
  total: s.total,
  cashReceived: s.cashReceived,
});

const fromRecord = (r: OutboxRecord): ReceiptData => ({
  number: null,
  createdAt: r.body.createdAt,
  seller: r.userName,
  lines: r.body.lines.map((l) => ({ key: l.id, name: r.show[l.productId]?.name ?? '—', qty: l.qty, unitPrice: l.unitPrice })),
  total: recordTotal(r),
  cashReceived: r.body.cashReceived,
});

const day = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' });
const time = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });
/** "24 ديسمبر 2026 · 12:33 ص" (Cairo). */
const when = (iso: string) => `${day.format(new Date(iso))} · ${time.format(new Date(iso))}`;

// Only while this page is open (the stickers keep their own print setup): small margins for the 80 mm roll.
// No @page size: the printer's paper is used, so the same page prints on the roll or at the top of an A4 sheet.
const PRINT_SETUP = '@media print{@page{margin:3mm}}';

export function Receipt({ id }: { id: string }) {
  const [sale, setSale] = useState<SaleView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const copy = new URLSearchParams(window.location.search).get('copy') === '1';
  const { version } = useStatus();
  const queued = readQueued(id);

  useEffect(() => {
    if (queued) return;
    api<{ sale: SaleView }>(`/api/sales/${id}`).then(
      (r) => {
        setSale(r.sale);
        setLoadError(null);
      },
      (err: unknown) => setLoadError(isOffline(err) ? 'البيعة دي مش على الجهاز ده، والإيصال محتاج نت. وصّل النت وجرّب تاني.' : errorText(err)),
    );
  }, [id, !queued, version]); // loads again once the sale has left the device

  const back = `/sales/${id}${copy ? '' : '?done=1'}`;
  if (queued?.status === 'refused') {
    return (
      <div className="stack">
        <NoticeBox notice={{ kind: 'bad', text: 'البيعة دي ماتسجلتش في السيستم، فمينفعش نطبع لها إيصال.' }} />
        <a className="btn btn-outline btn-lg" href={back}>رجوع</a>
      </div>
    );
  }
  if (loadError && !queued) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  const data = queued ? fromRecord(queued) : sale ? fromSale(sale) : null;
  if (!data) return null;
  const totalPieces = data.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="stack">
      <style>{PRINT_SETUP}</style>
      <div className="grid g2 no-print">
        <button type="button" className="btn btn-primary btn-lg" onClick={() => window.print()}>
          <Icon name="file" />
          اطبع
        </button>
        <a className="btn btn-outline btn-lg" href={back}>رجوع</a>
      </div>

      <article className="receipt" aria-label="الإيصال">
        <header className="rc-head">
          <span className="rc-logo">ملاذ</span>
          <div className="rc-shop">{SHOP.name}</div>
          {SHOP.address && <div>{SHOP.address}</div>}
          {SHOP.phone && <div><span className="ltr">{SHOP.phone}</span></div>}
        </header>

        {copy && <div className="rc-copy">نسخة</div>}

        {data.number !== null ? (
          <div className="rc-number">
            <div className="ltr rc-num">{saleNumber(data.number)}</div>
            <Code128 text={saleNumber(data.number)} />
          </div>
        ) : (
          <div className="rc-unsent">الرقم هيظهر لما تتبعت</div>
        )}

        <div className="rc-meta">
          <div>{when(data.createdAt)}</div>
          <div>البايع: {data.seller}</div>
        </div>

        <div className="rc-rule" />
        {data.lines.map((l) => (
          <div className="rc-line" key={l.key}>
            <div className="rc-name">{l.name}</div>
            <div className="rc-row">
              <span className="ltr">{l.qty} × {formatAmount(l.unitPrice)}</span>
              <span className="rc-amount">{formatMoney(l.qty * l.unitPrice)}</span>
            </div>
          </div>
        ))}
        <div className="rc-rule" />

        <div className="rc-row"><span>عدد القطع</span><span>{pieces(totalPieces)}</span></div>
        <div className="rc-row rc-total"><span>الإجمالي</span><span className="rc-amount">{formatMoney(data.total)}</span></div>
        <div className="rc-row"><span>استلمنا كاش</span><span className="rc-amount">{formatMoney(data.cashReceived)}</span></div>
        <div className="rc-row"><span>الباقي</span><span className="rc-amount">{formatMoney(data.cashReceived - data.total)}</span></div>
        <div className="rc-rule" />

        {SHOP.footer && <p className="rc-footer">{SHOP.footer}</p>}
        <p className="rc-thanks">شكراً لزيارتك، نوّرتنا! مستنيينك تاني</p>
      </article>
    </div>
  );
}

/**
 * A Code 128 (set B) as SVG: bars only, quiet zones included; the text is printed separately, big.
 * One module = 0.5 mm (4 dots on a 203 dpi thermal printer), so "S-0001" is about 60 mm wide.
 */
export function Code128({ text }: { text: string }) {
  const { bars, width } = code128Bars(text);
  const HEIGHT = 24; // modules (12 mm)
  return (
    <svg
      className="code128"
      viewBox={`0 0 ${width} ${HEIGHT}`}
      style={{ width: `${width * 0.5}mm`, height: `${HEIGHT * 0.5}mm` }}
      role="img"
      aria-label={`باركود ${text}`}
      shapeRendering="crispEdges"
    >
      <rect x="0" y="0" width={width} height={HEIGHT} fill="#fff" />
      {bars.map(([x, w]) => (
        <rect key={x} x={x} y="0" width={w} height={HEIGHT} fill="#000" />
      ))}
    </svg>
  );
}
