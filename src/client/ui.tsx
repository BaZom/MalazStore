// Small pieces shared by several screens.
import type { CSSProperties, ReactNode } from 'react';
import { formatMoney } from '../shared/money.ts';
import { pieces } from '../shared/plural.ts';
import { thumbText, type Product } from '../shared/products.ts';
import { purchaseNumber, stockLevel } from '../shared/stock.ts';
import type { SupplierPrice } from '../shared/purchasing.ts';
import { ApiError } from './api.ts';
import { Icon } from './Icon.tsx';

export type Notice = { kind: 'ok' | 'bad'; text: string } | null;

export const errorText = (err: unknown) => (err instanceof ApiError ? err.message : 'حصلت مشكلة. جرّب تاني.');

export function NoticeBox({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <div className={`alert ${notice.kind === 'ok' ? 'a-ok' : 'a-bad'}`} role={notice.kind === 'bad' ? 'alert' : 'status'}>
      <Icon name={notice.kind === 'ok' ? 'check' : 'alert'} size={18} />
      <span>{notice.text}</span>
    </div>
  );
}

const dayMonthFormat = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' });

/** "1 ديسمبر" (Cairo day). */
export const dayMonth = (iso: string | Date) => dayMonthFormat.format(new Date(iso));

/** Where a cost came from: "1 ديسمبر، من الدفتر" / "3 ديسمبر، P-0001". */
export const priceWhen = (p: Pick<SupplierPrice, 'at' | 'source' | 'purchaseNumber'>) =>
  `${dayMonth(p.at)}، ${p.source === 'opening' ? 'من الدفتر' : purchaseNumber(p.purchaseNumber ?? 0)}`;

/** Second name · category · first barcode, as under a product name in the mockups. */
export function productMeta(p: Product): ReactNode {
  const parts: ReactNode[] = [p.altName, p.category].filter(Boolean);
  if (p.barcodes[0]) parts.push(<span key="bc" className="ltr">{p.barcodes[0]}</span>);
  return parts.map((part, i) => (
    <span key={i}>
      {i > 0 && ' · '}
      {part}
    </span>
  ));
}

const STOCK_BADGE = { ok: 'b-ok', low: 'b-low', out: 'b-out' } as const;

/** Stock as a coloured badge: "35 قطعة" (متوفر), "قطعتين" (قليل), "خلصان". `long` adds the count: "خلصان · 0 قطعة". */
export function StockBadge({ onHand, long = false, style }: { onHand: number; long?: boolean; style?: CSSProperties }) {
  const level = stockLevel(onHand);
  const text = level === 'out' ? (long ? `خلصان · ${onHand < 0 ? onHand : 0} قطعة` : 'خلصان') : pieces(onHand);
  return <span className={`badge ${STOCK_BADGE[level]}`} style={style}>{text}</span>;
}

/** Pieces as a plain count, 0 included: "0 قطعة", "قطعة واحدة", "قطعتين", "5 قطع". */
export const count = (n: number) => (n === 0 ? '0 قطعة' : pieces(n));

/** A new random id for an operation (the server saves the same id once). Works on http too, unlike crypto.randomUUID. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Two letters for a supplier's avatar, skipping "ال": "النيل للإلكترونيات" → "ني", "مخزن الهدى" → "مخ". */
export function supplierInitials(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return (first.startsWith('ال') && first.length > 3 ? first.slice(2) : first).slice(0, 2);
}

/** A product as a row (mockups: .prow), linking to its page unless `as="div"`. */
export function ProductRow({ product, end, as = 'a' }: { product: Product; end?: ReactNode; as?: 'a' | 'div' }) {
  const content = (
    <>
      <span className="thumb">{thumbText(product.name)}</span>
      <span className="info">
        <span className="name">{product.name}</span>
        <br />
        <span className="meta">{productMeta(product)}</span>
      </span>
      <span className="end">
        {end ?? (
          <>
            <span className="price">{formatMoney(product.defaultPrice)}</span>
            <StockBadge onHand={product.onHand} />
          </>
        )}
      </span>
    </>
  );
  return as === 'a' ? (
    <a className="prow" href={`/products/${product.id}`}>{content}</a>
  ) : (
    <div className="prow">{content}</div>
  );
}
