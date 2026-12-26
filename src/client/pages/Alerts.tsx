// mockups/alerts.html — the owner's alerts (block 05 decisions 20–21). Sales are never blocked; anything unusual lands
// here: a sale below the selling price, stock going below 0, a product sold without ever being bought, a sale that
// arrived after its day was closed or after its product was counted, a daily close or a count with a difference, and
// damaged returns. "تمام، شفته" (each) or "شفت الكل" moves them to the archive tab. Owner only; needs the net.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { alertCount, pieces } from '../../shared/plural.ts';
import { ALERT_KINDS, ALERT_LABELS, ALERTS_PAGE, type Alert, type AlertKind, type AlertList } from '../../shared/alerts.ts';
import { returnNumber } from '../../shared/returns.ts';
import { countNumber } from '../../shared/stock-counts.ts';
import { saleNumber } from '../../shared/stock.ts';
import { api } from '../api.ts';
import { Icon, type IconName } from '../Icon.tsx';
import { count, dayMonth, errorText, NoticeBox, timeWhen, type Notice } from '../ui.tsx';

/** Always shown as chips (mockups/alerts.html); the other kinds show when they have alerts. */
const ALWAYS: AlertKind[] = ['below_price', 'negative_stock', 'count_difference'];

const LOOK: Record<AlertKind, { title: string; icon: IconName; dot: string; bad?: boolean }> = {
  below_price: { title: 'بيعة تحت السعر', icon: 'tag', dot: 'sale' },
  negative_stock: { title: 'المخزون بقى بالسالب', icon: 'alert', dot: 'sale', bad: true },
  never_bought: { title: 'اتباع من غير ما يتشرى', icon: 'box', dot: 'buy' },
  late_after_close: { title: 'بيعة وصلت بعد قفل اليوم', icon: 'wifioff', dot: 'ret' },
  close_difference: { title: 'فرق في الدرج', icon: 'cash', dot: 'count' },
  count_difference: { title: 'فرق جرد', icon: 'clipboard', dot: 'count' },
  damaged_return: { title: 'مرتجع تالف', icon: 'ret', dot: 'ret' },
  late_after_count: { title: 'بيعة وصلت بعد الجرد', icon: 'wifioff', dot: 'count' },
};

/** "بيعة تحت السعر · Oral-B iO9" (the owner home's "محتاج انتباهك" uses it too). */
export function alertTitle(a: Alert): string {
  const what = a.productName ?? (a.kind === 'close_difference' && a.day ? dayMonth(a.day) : a.saleNumber !== null ? saleNumber(a.saleNumber) : '');
  return what ? `${LOOK[a.kind].title} · ${what}` : LOOK[a.kind].title;
}

/** "−200 ج.م." / "+50 ج.م." with the sign kept beside the number. */
const signedMoney = (n: number) => (
  <>
    <span className="ltr">{n < 0 ? '−' : n > 0 ? '+' : ''}{formatAmount(Math.abs(n))}</span> ج.م.
  </>
);

export function Alerts() {
  const [tab, setTab] = useState<'new' | 'seen'>('new');
  const [kind, setKind] = useState<AlertKind | null>(null);
  const [page, setPage] = useState(0);
  const [list, setList] = useState<AlertList | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams({ tab, page: String(page) });
    if (kind) params.set('kind', kind);
    let stale = false;
    api<AlertList>(`/api/alerts?${params}`).then(
      (r) => !stale && setList(r),
      (err: unknown) => !stale && setNotice({ kind: 'bad', text: errorText(err) }),
    );
    return () => {
      stale = true;
    };
  }, [tab, kind, page, version]);

  async function markSeen(items: Alert[]) {
    setBusy(true);
    setNotice(null);
    try {
      await api('/api/alerts/seen', { method: 'POST', body: { items: items.map((a) => ({ kind: a.kind, sourceId: a.sourceId })) } });
      setVersion((v) => v + 1);
    } catch (err) {
      setNotice({ kind: 'bad', text: errorText(err) });
    }
    setBusy(false);
  }

  const chips = list ? ALERT_KINDS.filter((k) => ALWAYS.includes(k) || (list.counts[k] ?? 0) > 0) : [];
  const pages = list ? Math.max(1, Math.ceil(list.total / ALERTS_PAGE)) : 1;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>التنبيهات</h1>
          <p>مفيش بيعة بتتمنع. أي حاجة غريبة بتتسجّل وتوصلك هنا تراجعها.</p>
        </div>
      </div>
      <div className="stack">
        {list && (
          <div className="chips" role="group" aria-label="المراجعة">
            <button type="button" className={`chip${tab === 'new' ? ' on' : ''}`} aria-pressed={tab === 'new'} onClick={() => { setTab('new'); setKind(null); setPage(0); }}>
              محتاجة مراجعة <span className="c">{list.unseen}</span>
            </button>
            <button type="button" className={`chip${tab === 'seen' ? ' on' : ''}`} aria-pressed={tab === 'seen'} onClick={() => { setTab('seen'); setKind(null); setPage(0); }}>
              الأرشيف <span className="c">{list.seen}</span>
            </button>
          </div>
        )}
        {list && (
          <div className="chips" role="group" aria-label="نوع التنبيه">
            <button type="button" className={`chip${kind === null ? ' on' : ''}`} aria-pressed={kind === null} onClick={() => { setKind(null); setPage(0); }}>
              الكل {(tab === 'new' ? list.unseen : list.seen) > 0 && <span className="c">{tab === 'new' ? list.unseen : list.seen}</span>}
            </button>
            {chips.map((k) => (
              <button key={k} type="button" className={`chip${kind === k ? ' on' : ''}`} aria-pressed={kind === k} onClick={() => { setKind(k); setPage(0); }}>
                {ALERT_LABELS[k]} {(list.counts[k] ?? 0) > 0 && <span className="c">{list.counts[k]}</span>}
              </button>
            ))}
          </div>
        )}
        <NoticeBox notice={notice} />

        {list && (
          <div className="section-title">
            <h2>{tab === 'new' ? 'محتاجة مراجعة' : 'اتراجعت'}</h2>
            {tab === 'new' && list.alerts.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void markSeen(list.alerts)}>
                <Icon name="check" size={18} />
                شفت الكل{list.total > list.alerts.length ? ` (${alertCount(list.alerts.length)})` : ''}
              </button>
            )}
          </div>
        )}
        {list && list.alerts.length === 0 && (
          <div className="alert a-ok">
            <Icon name="check" size={18} />
            <span>{tab === 'new' ? 'مفيش تنبيهات محتاجة مراجعة. كله تمام!' : 'لسه مفيش تنبيهات اتراجعت.'}</span>
          </div>
        )}
        {list?.alerts.map((a) => <AlertCard key={`${a.kind}-${a.sourceId}`} alert={a} busy={busy} onSeen={() => void markSeen([a])} />)}

        {list && list.total > ALERTS_PAGE && (
          <div className="row between">
            <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>الأحدث</button>
            <span className="small muted">صفحة {page + 1} من {pages}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>الأقدم</button>
          </div>
        )}
        <div className="empty">لما تخلّص المراجعة، التنبيه بيروح الأرشيف ويفضل موجود في سجل العمليات.</div>
      </div>
    </>
  );
}

function AlertCard({ alert: a, busy, onSeen }: { alert: Alert; busy: boolean; onSeen: () => void }) {
  const look = LOOK[a.kind];
  const unseen = a.seenAt === null;
  const ref = a.countNumber !== undefined ? countNumber(a.countNumber) : a.returnNumber !== undefined ? returnNumber(a.returnNumber) : a.saleNumber !== null ? saleNumber(a.saleNumber) : null;
  const meta = [timeWhen(a.at), a.byName].filter(Boolean).join(' · ');
  return (
    <section className="card stack" style={unseen ? { borderColor: '#E0A21B' } : undefined}>
      <div className="row">
        <span className={`tl-dot ${look.dot}`} style={look.bad ? { background: 'var(--bad-s)', color: 'var(--bad)' } : undefined}>
          <Icon name={look.icon} size={18} />
        </span>
        <div style={{ flex: 1 }}>
          <div className="bold">{alertTitle(a)}</div>
          <div className="small muted">
            {meta}
            {ref && <> · <span className="ltr">{ref}</span></>}
          </div>
        </div>
        {unseen ? <span className="badge b-low">جديد</span> : <span className="badge b-info">اتشاف {dayMonth(a.seenAt!)}</span>}
      </div>
      <Details alert={a} />
      <div className="actions">
        {unseen && (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onSeen}>
            <Icon name="check" size={18} />
            تمام، شفته
          </button>
        )}
        <Links alert={a} />
      </div>
    </section>
  );
}

function Details({ alert: a }: { alert: Alert }) {
  switch (a.kind) {
    case 'below_price':
      return (
        <div>
          <div className="kv"><span className="k">اتباعت بـ</span><span className="v">{formatMoney(a.unitPrice!)}{a.qty! > 1 && ` × ${a.qty}`}</span></div>
          <div className="kv"><span className="k">سعر البيع وقتها</span><span className="v">{formatMoney(a.listPrice!)}</span></div>
          <div className="kv"><span className="k">الفرق</span><span className="v" style={{ color: 'var(--bad)' }}>{signedMoney(-a.amount!)}</span></div>
          <div className="alert a-warn" style={{ marginTop: 10 }}><Icon name="info" size={18} /><span>البيعة اتسجلت عادي، والبائع شاف تنبيه وقت البيع.</span></div>
        </div>
      );
    case 'negative_stock':
      return (
        <div>
          <div className="kv"><span className="k">المسجّل قبل البيعة</span><span className="v">{a.onHandBefore! <= 0 ? 'خلصان' : count(a.onHandBefore!)}</span></div>
          <div className="kv"><span className="k">اتباع</span><span className="v">{pieces(a.qty!)}</span></div>
          <div className="kv"><span className="k">المخزون دلوقتي</span><span className="v" style={a.onHandNow! < 0 ? { color: 'var(--bad)' } : undefined}><span className="ltr">{a.onHandNow}</span></span></div>
          <div className="alert a-info" style={{ marginTop: 10 }}><Icon name="clipboard" size={18} /><span>غالباً في بضاعة دخلت ومتسجّلتش. اعمل جرد للمنتج ده أو سجّل الشراء.</span></div>
        </div>
      );
    case 'never_bought':
      return (
        <div>
          <div className="kv"><span className="k">اتباع</span><span className="v">{pieces(a.qty!)} بـ {formatMoney(a.amount!)}</span></div>
          <div className="alert a-info" style={{ marginTop: 10 }}><Icon name="box" size={18} /><span>المنتج ده ماتشراش قبل كده، فتكلفته اتسجلت صفر والمكسب هيبان أكبر من الحقيقي. سجّل الشراء بتاريخه.</span></div>
        </div>
      );
    case 'late_after_close':
      return (
        <div>
          <div className="kv"><span className="k">اتباعت</span><span className="v">{timeWhen(a.at)}</span></div>
          <div className="kv"><span className="k">وصلت للسيستم</span><span className="v">{timeWhen(a.receivedAt!)}</span></div>
          <div className="kv"><span className="k">المبلغ</span><span className="v">{formatMoney(a.amount!)}</span></div>
          <div className="alert a-info" style={{ marginTop: 10 }}><Icon name="cash" size={18} /><span>يوم {dayMonth(a.day!)} كان اتقفل قبل ما توصل، فالمبلغ ده مش في حساب الدرج بتاع اليوم ده. القفل نفسه ماتغيرش.</span></div>
        </div>
      );
    case 'close_difference':
      return (
        <div>
          <div className="kv"><span className="k">اليوم</span><span className="v">{dayMonth(a.day!)}</span></div>
          <div className="kv"><span className="k">المفروض في الدرج</span><span className="v">{formatMoney(a.expected!)}</span></div>
          <div className="kv"><span className="k">اتعدّ</span><span className="v">{formatMoney(a.counted!)}</span></div>
          <div className="kv"><span className="k">الفرق</span><span className="v" style={a.amount! < 0 ? { color: 'var(--bad)' } : undefined}>{signedMoney(a.amount!)}</span></div>
          {a.reason && <p className="small" style={{ marginTop: 8 }}>السبب: {a.reason}</p>}
        </div>
      );
    case 'count_difference':
      return (
        <>
          <div className="grid g3">
            <div className="stat"><div className="label">المسجّل</div><div className="value" style={{ fontSize: 22 }}>{a.recorded}</div></div>
            <div className="stat"><div className="label">الفعلي</div><div className="value" style={{ fontSize: 22 }}>{a.actual}</div></div>
            <div className="stat">
              <div className="label">{a.amount! < 0 ? 'العجز بالتكلفة' : 'الزيادة بالتكلفة'}</div>
              <div className="value" style={{ fontSize: 22 }}>{formatMoney(Math.abs(a.amount!)).replace(' ج.م.', '')} <span className="unit">ج.م.</span></div>
            </div>
          </div>
          {a.reason && <p className="small">السبب: {a.reason}</p>}
        </>
      );
    case 'damaged_return':
      return (
        <div>
          <div className="kv"><span className="k">رجع تالف</span><span className="v">{pieces(a.qty!)}</span></div>
          <div className="kv"><span className="k">رجّعنا للزبون</span><span className="v">{formatMoney(a.refund!)}</span></div>
          <div className="kv"><span className="k">الخسارة بالتكلفة</span><span className="v" style={{ color: 'var(--bad)' }}>{formatMoney(a.amount!)}</span></div>
          <div className="kv"><span className="k">من البيعة</span><span className="v ltr">{saleNumber(a.saleNumber!)}</span></div>
          {a.reason && <p className="small" style={{ marginTop: 8 }}>السبب: {a.reason}</p>}
        </div>
      );
    case 'late_after_count':
      return (
        <div>
          <div className="kv"><span className="k">اتباعت</span><span className="v">{pieces(a.qty!)} · {timeWhen(a.soldAt!)}</span></div>
          <div className="kv"><span className="k">وصلت للسيستم</span><span className="v">{timeWhen(a.receivedAt!)}</span></div>
          <div className="alert a-warn" style={{ marginTop: 10 }}>
            <Icon name="wifioff" size={18} />
            <span>البيعة دي اتعملت قبل ما المنتج يتعدّ في الجرد <span className="ltr">{countNumber(a.countNumber!)}</span> ووصلت بعده، فممكن تكون اتخصمت مرتين. اعدّ المنتج تاني.</span>
          </div>
        </div>
      );
  }
}

function Links({ alert: a }: { alert: Alert }) {
  if (a.kind === 'count_difference') return <a className="btn btn-outline btn-sm" href={`/stock-count/${a.countId}`}>افتح العملية</a>;
  if (a.kind === 'negative_stock' || a.kind === 'late_after_count') {
    return (
      <>
        <a className="btn btn-outline btn-sm" href="/stock-count">اعمل جرد</a>
        {a.saleId && <a className="btn btn-ghost btn-sm" href={`/sales/${a.saleId}`}>افتح البيعة</a>}
      </>
    );
  }
  if (a.kind === 'close_difference') return null; // a saved close has no page of its own
  return a.saleId ? <a className="btn btn-outline btn-sm" href={`/sales/${a.saleId}`}>{a.kind === 'damaged_return' ? 'افتح البيعة' : 'افتح العملية'}</a> : null;
}
