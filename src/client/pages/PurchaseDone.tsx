// mockups/purchase-done.html — the saved purchase, with its date (past-dated ones marked). Users who may not see costs get quantities and the total
// paid only (owner decision 5). Owner: cost changes, "غيّر سعر البيع" when a cost reached the selling
// price (decision 13), and cancel while none of its products moved since (decision 4). Owner adjustments
// 2026-12-23: what was paid, the rest owed and its due day; selling prices changed by the purchase; a cancel
// keeps what was paid as a credit with the supplier; "اطبع الباركود" for its products, one sticker per piece.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { pieces, stickerCount } from '../../shared/plural.ts';
import { thumbText } from '../../shared/products.ts';
import { purchaseNumber } from '../../shared/stock.ts';
import { cairoToday, PAID_FROM_LABELS, type PurchaseView } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { stickersPath } from './Stickers.tsx';
import { count, dayMonth, errorText, NoticeBox, type Notice } from '../ui.tsx';

/** The Cairo day (YYYY-MM-DD) of a saved time. */
const dayOf = (iso: string) => cairoToday(new Date(iso));

export function PurchaseDone({ me, id }: { me: Me; id: string }) {
  const [purchase, setPurchase] = useState<PurchaseView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const fresh = new URLSearchParams(window.location.search).has('done');
  const costs = can(me, 'viewCosts');
  const owner = me.role === 'owner';

  useEffect(() => {
    api<{ purchase: PurchaseView }>(`/api/purchases/${id}`).then(
      (r) => setPurchase(r.purchase),
      (err: unknown) => setLoadError(errorText(err)),
    );
  }, [id]);

  if (loadError) return <NoticeBox notice={{ kind: 'bad', text: loadError }} />;
  if (!purchase) return null;
  const number = purchaseNumber(purchase.number);
  const cancelled = purchase.cancelledAt !== null;
  const changed = purchase.lines.filter((l) => l.costChanged && l.lastCostBefore != null);
  const firstCost = purchase.lines.filter((l) => l.costChanged && l.lastCostBefore == null);
  const tooHigh = purchase.lines.filter((l) => l.unitCost !== undefined && l.unitCost >= l.defaultPrice && l.sellPriceBefore === null);
  const priced = purchase.lines.filter((l) => l.sellPriceBefore !== null);
  const paidNow = purchase.paidNow ?? purchase.total; // costs: only users who see costs get it
  const rest = purchase.total - paidNow;
  const totalPieces = purchase.lines.reduce((n, l) => n + l.qty, 0);
  const supplierName = purchase.supplierName ?? 'مش فاكر';
  const pastDated = purchase.purchasedOn < dayOf(purchase.createdAt); // entered later than the day it was bought

  async function cancel() {
    const paidNote =
      paidNow > 0 && purchase!.supplierName
        ? `\n\nاللي اتدفع (${formatMoney(paidNow)}) هيفضل محسوب إنه اتدفع لـ${purchase!.supplierName}، ويبقى رصيد لينا عنده${rest > 0 ? `، والباقي (${formatMoney(rest)}) مش هيبقى علينا` : ''}. لو هتسجّل الشراء تاني صح، اكتب في "دفعنا كام" اللي اتدفع زيادة بس (أو صفر).`
        : '';
    const priceNote = priced.length > 0 ? '\n\nسعر البيع اللي اتغيّر مع الشراء هيرجع زي ما كان.' : '';
    if (!window.confirm(`تلغي الشراء ${number}؟ المخزون والتكلفة هيرجعوا زي ما كانوا قبله، والشراء هيفضل متسجل إنه اتلغى.${priceNote}${paidNote}`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ purchase: PurchaseView }>(`/api/purchases/${id}/cancel`, { method: 'POST' });
      setPurchase(r.purchase);
      setNotice({ kind: 'ok', text: `الشراء اتلغى. المخزون والتكلفة رجعوا زي ما كانوا.${paidNote ? ' اللي اتدفع فاضل رصيد لينا عند المورّد.' : ''} لو عايز، سجّله تاني صح.` });
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div className="done">
          <span className="check" style={cancelled ? { background: 'var(--line)' } : undefined}><Icon name={cancelled ? 'x' : 'check'} size={44} /></span>
          <h1>{cancelled ? `الشراء ${number} اتلغى` : fresh ? 'تمام! الشراء اتسجل' : `شراء ${number}`}</h1>
          <p className="muted">
            {cancelled ? 'المخزون والتكلفة رجعوا زي ما كانوا قبله' : 'المخزون والتكلفة اتحدّثوا'} · شراء رقم <span className="ltr">{number}</span> · {dayMonth(purchase.purchasedOn)} · {purchase.supplierName ? `من ${purchase.supplierName}` : 'المورّد: مش فاكر'}
          </p>
        </div>

        <div className="plist">
          {purchase.lines.map((l) => (
            <div className="prow" key={l.id}>
              <span className="thumb">{thumbText(l.productName)}</span>
              <span className="info">
                <a className="name" href={`/products/${l.productId}`} style={{ color: 'inherit', textDecoration: 'none' }}>{l.productName}</a>
                <br />
                <span className="meta">{l.unitCost !== undefined ? `${l.qty} × ${formatMoney(l.unitCost)}` : pieces(l.qty)}</span>
              </span>
              <span className="end">
                {l.unitCost !== undefined && <span className="price">{formatMoney(l.qty * l.unitCost)}</span>}
                {!cancelled && <span className="badge b-ok">بقى {count(l.onHandAfter)}</span>}
              </span>
            </div>
          ))}
        </div>

        {costs && !cancelled && changed.map((l) => (
          <div className="alert a-info" key={l.id}>
            <Icon name="trend" size={18} />
            <span>
              <b>سعر شراء {l.productName} اتغير: {formatAmount(l.lastCostBefore!)} ← {formatAmount(l.unitCost!)}</b>
              {l.lastSupplierNameBefore && l.lastSupplierNameBefore !== purchase.supplierName ? ` (كان من ${l.lastSupplierNameBefore}، دلوقتي من ${supplierName})` : ''}. اتسجل في تاريخ الأسعار.
              {owner && <> <a href={`/products/${l.productId}/history`}>شوف التاريخ</a></>}
            </span>
          </div>
        ))}
        {costs && !cancelled && firstCost.length > 0 && (
          <div className="alert a-info"><Icon name="info" size={18} /><span>أول سعر شراء لـ{firstCost.map((l) => l.productName).join(' و')}: اتسجل في تاريخ الأسعار.</span></div>
        )}
        {!cancelled && priced.map((l) => (
          <div className="alert a-info" key={`price-${l.id}`}>
            <Icon name="tag" size={18} />
            <span>
              <b>سعر بيع {l.productName} اتغير: {formatAmount(l.sellPriceBefore!)} ← {formatAmount(l.defaultPrice)}</b>. اتسجل في تاريخ الأسعار مع الشراء ده.
              {owner && <> <a href={`/products/${l.productId}/history`}>شوف التاريخ</a></>}
              {' '}<a href={stickersPath([l.productId], 'stock')}>اطبع ملصقات بالسعر الجديد</a> للمخزون كله، عشان القديمة عليها السعر القديم.
            </span>
          </div>
        ))}
        {costs && !cancelled && tooHigh.map((l) => (
          <div className="alert a-warn" key={l.id}>
            <Icon name="alert" size={18} />
            <span>
              <b>سعر شراء {l.productName} ({formatMoney(l.unitCost!)}) قد سعر البيع ({formatMoney(l.defaultPrice)}) أو أكتر.</b>
              {owner ? <> <a href={`/products/${l.productId}/history`}>غيّر سعر البيع</a></> : ' قول لصاحب المحل يراجع سعر البيع.'}
            </span>
          </div>
        ))}

        <div>
          <div className="kv">
            <span className="k">المورّد</span>
            <span className="v">{owner && purchase.supplierId ? <a href={`/suppliers?id=${purchase.supplierId}`} style={{ textDecoration: 'none' }}>{supplierName}</a> : supplierName}</span>
          </div>
          <div className="kv"><span className="k">اشترينا يوم</span><span className="v">{dayMonth(purchase.purchasedOn)}{pastDated && ' (تاريخ قديم)'}</span></div>
          {costs && !cancelled && changed.map((l) => (
            <div className="kv" key={l.id}><span className="k">متوسط تكلفة {l.productName} دلوقتي</span><span className="v">{formatMoney(l.avgCostAfter!)}</span></div>
          ))}
          <div className="kv"><span className="k">عدد القطع</span><span className="v">{count(totalPieces)}</span></div>
          <div className="kv"><span className="k">اتدفع</span><span className="v">{rest > 0 ? `${formatMoney(paidNow)} ${PAID_FROM_LABELS[purchase.paidFrom]}` : PAID_FROM_LABELS[purchase.paidFrom]}</span></div>
          {rest > 0 && (
            <div className="kv">
              <span className="k">{cancelled ? 'كان باقي' : 'الباقي علينا'}</span>
              <span className="v">{formatMoney(rest)}{purchase.dueOn ? ` · لحد ${dayMonth(purchase.dueOn)}` : ''}</span>
            </div>
          )}
          <div className="kv"><span className="k">سجّله</span><span className="v">{purchase.createdByName} · {dayMonth(purchase.createdAt)}</span></div>
          {cancelled && <div className="kv"><span className="k">لغاه</span><span className="v">{purchase.cancelledByName} · {dayMonth(purchase.cancelledAt!)}</span></div>}
          <div className="kv total"><span className="k">إجمالي الشراء</span><span className="v" style={cancelled ? { textDecoration: 'line-through' } : undefined}>{formatMoney(purchase.total)}</span></div>
        </div>

        <NoticeBox notice={notice} />
        {!cancelled && (
          <a className="btn btn-outline btn-block" href={stickersPath(purchase.lines.map((l) => l.productId), purchase.lines.map((l) => l.qty))}>
            <Icon name="barcode" />
            اطبع الباركود للبضاعة دي ({stickerCount(totalPieces)})
          </a>
        )}
        <div className="grid g2">
          <a className="btn btn-primary btn-block" href="/purchase"><Icon name="plus" />شراء جديد</a>
          <a className="btn btn-outline btn-block" href="/">الرئيسية</a>
        </div>
      </section>

      {owner && !cancelled && (
        <section className="card stack tight">
          <h2>غلطت في الشراء ده؟</h2>
          {purchase.cancellable ? (
            <>
              <p className="small muted">الشراء مش بيتعدّل. تقدر تلغيه (المخزون والتكلفة يرجعوا زي ما كانوا، والشراء يفضل متسجل إنه اتلغى) وتسجله تاني صح.</p>
              <button className="btn btn-outline" type="button" disabled={busy} onClick={() => void cancel()}>
                <Icon name="x" />
                إلغاء الشراء
              </button>
            </>
          ) : (
            <p className="small muted">مينفعش يتلغى دلوقتي: فيه منتج منه اتباع أو اتشرى تاني بعده. لو فيه فرق في الكمية، بيتصلّح بالجرد.</p>
          )}
        </section>
      )}
    </div>
  );
}
