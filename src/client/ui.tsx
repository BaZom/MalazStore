// Small pieces shared by several screens.
import type { ReactNode } from 'react';
import { formatMoney } from '../shared/money.ts';
import { thumbText, type Product } from '../shared/products.ts';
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
      <span className="end">{end ?? <span className="price">{formatMoney(product.defaultPrice)}</span>}</span>
    </>
  );
  return as === 'a' ? (
    <a className="prow" href={`/products/${product.id}`}>{content}</a>
  ) : (
    <div className="prow">{content}</div>
  );
}
