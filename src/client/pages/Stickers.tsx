// Owner adjustments 2026-12-23 (item 4): barcode stickers, printed from the browser on any printer. Each
// sticker: the product's name, its shop EAN-13 drawn as bars (our own small SVG, no library) and the digits, and
// the selling price at printing time (owner, 2026-12-26).
// From the product page: one product, 1 copy. From the products list: the products shown, one copy per piece
// in the shop (at least 1). From a saved purchase: its products, one copy per piece bought. Copies of the same
// product fill the sheet side by side. Only the stickers are printed (@media print in malaz.css). Anyone who sees products.
import { useEffect, useState } from 'react';
import { ean13Modules, isEan13 } from '../../shared/barcode.ts';
import { formatMoney } from '../../shared/money.ts';
import { stickerCount } from '../../shared/plural.ts';
import { thumbText, type Product } from '../../shared/products.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { errorText, NoticeBox, StockBadge } from '../ui.tsx';

/** Most copies of one product in one go (keeps the page light). */
const MAX_COPIES = 500;

/**
 * The stickers page for these products. Copies: 'stock' = one per piece in the shop; a list = that many for
 * each product, in the same order as `ids` (e.g. the pieces of a purchase); none = 1 each.
 */
export function stickersPath(ids: string[], copies?: 'stock' | number[]): string {
  const n = copies === 'stock' ? '&copies=stock' : copies ? `&n=${copies.join(',')}` : '';
  return `/products/stickers?ids=${ids.join(',')}${n}`;
}

const parseCopies = (text: string) => (/^\d+$/.test(text.trim()) ? Math.min(Number(text.trim()), MAX_COPIES) : 0);

export function Stickers() {
  const params = new URLSearchParams(window.location.search);
  const ids = (params.get('ids') ?? '').split(',').filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const perPiece = params.get('copies') === 'stock';
  const asked = new Map(ids.map((id, i) => [id, parseCopies((params.get('n') ?? '').split(',')[i] ?? '')]));
  const [products, setProducts] = useState<Product[] | null>(null);
  const [copies, setCopies] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api<{ products: Product[] }>('/api/products').then(
      (r) => {
        const byId = new Map(r.products.map((p) => [p.id, p]));
        const chosen = ids.flatMap((id) => byId.get(id) ?? []).filter((p) => p.barcode && isEan13(p.barcode));
        setProducts(chosen);
        const first = (p: Product) => (perPiece ? Math.min(Math.max(p.onHand, 1), MAX_COPIES) : asked.get(p.id) || 1);
        setCopies(Object.fromEntries(chosen.map((p) => [p.id, String(first(p))])));
      },
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, []);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!products) return null;
  const total = products.reduce((n, p) => n + parseCopies(copies[p.id] ?? ''), 0);
  const step = (id: string, d: number) => setCopies((c) => ({ ...c, [id]: String(Math.max(0, Math.min(MAX_COPIES, parseCopies(c[id] ?? '') + d))) }));

  return (
    <>
      <div className="no-print">
        <div className="page-head">
          <div>
            <h1>اطبع الباركود</h1>
            <p>كل ملصق عليه اسم المنتج والباركود بتاعه. اختار عدد النسخ واطبع من أي طابعة.</p>
          </div>
          {products.length > 0 && (
            <div className="actions">
              <button className="btn btn-primary" type="button" disabled={total === 0} onClick={() => window.print()}>
                <Icon name="barcode" />
                اطبع {total ? stickerCount(total) : ''}
              </button>
            </div>
          )}
        </div>

        {products.length === 0 ? (
          <div className="empty">مفيش منتجات نطبع لها باركود. ارجع <a href="/products">للمنتجات</a> واختار.</div>
        ) : (
          <div className="split">
            <section className="card stack tight">
              <div className="card-head" style={{ marginBottom: 0 }}>
                <h2>عدد النسخ</h2>
                <span className="small muted">{stickerCount(total)}</span>
              </div>
              {products.map((p) => (
                <div className="row" key={p.id} style={{ flexWrap: 'nowrap' }}>
                  <span className="thumb">{thumbText(p.name)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="bold">{p.name}</div>
                    <div className="small muted">
                      <span className="ltr">{p.barcode}</span> · في المحل <StockBadge onHand={p.onHand} />
                    </div>
                  </div>
                  <span className="stepper">
                    <button type="button" aria-label="أقل" onClick={() => step(p.id, -1)}><Icon name="minus" size={18} /></button>
                    <input
                      type="number"
                      min={0}
                      max={MAX_COPIES}
                      inputMode="numeric"
                      value={copies[p.id] ?? ''}
                      onChange={(e) => setCopies((c) => ({ ...c, [p.id]: e.target.value }))}
                      aria-label={`نسخ ${p.name}`}
                    />
                    <button type="button" aria-label="أكتر" onClick={() => step(p.id, 1)}><Icon name="plus" size={18} /></button>
                  </span>
                </div>
              ))}
              <p className="small muted">صفر = مش هيتطبع. لحد {MAX_COPIES} نسخة للمنتج الواحد.</p>
            </section>
            <aside className="stack">
              <section className="card stack tight">
                <h2>قبل ما تطبع</h2>
                <p className="small muted">في شاشة الطباعة: اختار الطابعة وحجم الورق، وخلّي الحجم "100%" (مش "ملاءمة الصفحة") عشان الباركود يتقري. الملصق مقاسه 5 × 3 سم.</p>
                <p className="small muted">الباركود ده بتاع المحل ومش بيتغير، فالملصقات القديمة بتفضل شغالة.</p>
              </section>
            </aside>
          </div>
        )}
        {total > 0 && (
          <div className="section-title" style={{ marginTop: 20 }}>
            <h2>شكل الملصقات</h2>
          </div>
        )}
      </div>

      <div className="sticker-sheet">
        {products.flatMap((p) =>
          Array.from({ length: parseCopies(copies[p.id] ?? '') }, (_, i) => (
            <div className="sticker" key={`${p.id}-${i}`}>
              <div className="sticker-name">{p.name}</div>
              <Ean13 code={p.barcode!} />
              <div className="sticker-price">{formatMoney(p.defaultPrice)}</div>
            </div>
          )),
        )}
      </div>
    </>
  );
}

/**
 * An EAN-13 as SVG: the 95 modules (guards a bit longer), with quiet zones, and the digits under the bars
 * (first digit outside on the left, then two groups of six). One module = 1 unit; the sticker sets the size.
 */
export function Ean13({ code }: { code: string }) {
  const bits = ean13Modules(code);
  const QUIET = 11;
  const width = QUIET + 95 + 7;
  const bars: { x: number; w: number; guard: boolean }[] = [];
  for (let i = 0; i < 95; ) {
    if (bits[i] !== '1') {
      i++;
      continue;
    }
    let j = i;
    while (bits[j] === '1') j++;
    bars.push({ x: QUIET + i, w: j - i, guard: i < 3 || (i >= 45 && i < 50) || i >= 92 });
    i = j;
  }
  const BAR_H = 44;
  const text = (x: number, digits: string) => (
    <text x={x} y={BAR_H + 9} textAnchor="middle" fontSize="9" fontFamily="ui-monospace, Menlo, Consolas, monospace" fill="#000">{digits}</text>
  );
  return (
    <svg className="ean13" viewBox={`0 0 ${width} ${BAR_H + 11}`} role="img" aria-label={`باركود ${code}`} shapeRendering="crispEdges">
      <rect x="0" y="0" width={width} height={BAR_H + 11} fill="#fff" />
      {bars.map((b) => (
        <rect key={b.x} x={b.x} y="0" width={b.w} height={b.guard ? BAR_H + 5 : BAR_H} fill="#000" />
      ))}
      {text(QUIET - 5, code[0]!)}
      {text(QUIET + 3 + 21, code.slice(1, 7))}
      {text(QUIET + 50 + 21, code.slice(7))}
    </svg>
  );
}
