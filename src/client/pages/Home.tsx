// mockups/home-owner.html and home-employee.html — quick actions; the owner also gets the stock card
// (pieces + value at cost) and the last operations (block 03 decision 14). Sales, drawer and profit cards
// arrive with blocks 04–06.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { productCount } from '../../shared/plural.ts';
import { purchaseNumber } from '../../shared/stock.ts';
import type { HomeSummary } from '../../shared/purchasing.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { firstName } from '../names.ts';
import { count, dayMonth, errorText, NoticeBox } from '../ui.tsx';

const greeting = () => (new Date().getHours() < 12 ? 'صباح الفل' : 'مساء الفل');

export function Home({ me }: { me: Me }) {
  return me.role === 'owner' ? <OwnerHome me={me} /> : <EmployeeHome me={me} />;
}

function OwnerHome({ me }: { me: Me }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()} يا {me.displayName}!</h1>
          <p>عايز تعمل إيه النهارده؟</p>
        </div>
      </div>
      <div className="grid g4">
        <a className="tile primary" href="/sell"><span className="ico"><Icon name="cart" size={24} /></span><span>بيع<small>سجّل بيعة جديدة</small></span></a>
        <a className="tile sun" href="/purchase"><span className="ico"><Icon name="box" size={24} /></span><span>شراء<small>بضاعة جديدة دخلت</small></span></a>
        <a className="tile light" href="/scan"><span className="ico"><Icon name="barcode" size={24} /></span><span>امسح باركود<small>اعرف أي منتج بسرعة</small></span></a>
        <a className="tile light" href="/daily-close"><span className="ico"><Icon name="cash" size={24} /></span><span>قفل اليوم<small>اعدّ فلوس الدرج</small></span></a>
      </div>
      <OwnerSummary />
    </>
  );
}

function OwnerSummary() {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    api<HomeSummary>('/api/home').then(setSummary, (err: unknown) => setLoadError(errorText(err)));
  }, []);
  if (loadError) return <div style={{ marginTop: 16 }}><NoticeBox notice={{ kind: 'bad', text: loadError }} /></div>;
  if (!summary) return null;
  const { stock, operations } = summary;

  return (
    <div className="stack" style={{ marginTop: 16 }}>
      <div className="grid g2">
        <a className="card stat" href="/products" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="label">القطع اللي في المحل</div>
          <div className="value">{count(stock.pieces)}</div>
          <div className="sub">{productCount(stock.products)}</div>
        </a>
        <div className="card stat">
          <div className="label">قيمة البضاعة بالتكلفة</div>
          <div className="value">{formatAmount(stock.value)} <span className="unit">ج.م.</span></div>
          <div className="sub">بمتوسط التكلفة لكل منتج</div>
        </div>
      </div>
      <section className="card">
        <div className="card-head"><h2>آخر العمليات</h2></div>
        {operations.length === 0 ? (
          <div className="empty small">لسه مفيش عمليات. ابدأ بـ<a href="/opening-stock">الرصيد الافتتاحي</a> من الدفتر، أو سجّل <a href="/purchase">شراء</a>.</div>
        ) : (
          <div className="timeline">
            {operations.map((op) =>
              op.kind === 'purchase' ? (
                <a className="tl-item" key={op.id} href={`/purchases/${op.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className="tl-dot buy"><Icon name="box" size={18} /></span>
                  <div style={{ flex: 1 }}>
                    <div className="bold">شراء <span className="ltr">{purchaseNumber(op.number)}</span> · {op.byName} {op.cancelled && <span className="badge b-out">اتلغى</span>}</div>
                    <div className="small muted">{op.names.join(' + ')} · {count(op.pieces)} · من {op.supplierName} · {dayMonth(op.at)}</div>
                  </div>
                  <div className="bold tnum" style={op.cancelled ? { textDecoration: 'line-through' } : undefined}>{formatMoney(op.total)}</div>
                </a>
              ) : (
                <a className="tl-item" key={`opening-${op.at}`} href="/opening-stock" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className="tl-dot count"><Icon name="clipboard" size={18} /></span>
                  <div style={{ flex: 1 }}>
                    <div className="bold">{op.correction ? 'تصحيح الرصيد الافتتاحي' : 'رصيد افتتاحي'}</div>
                    <div className="small muted">{op.correction ? productCount(op.products) : `نقلنا الدفتر للسيستم · ${productCount(op.products)} · ${count(op.pieces)}`} · {dayMonth(op.at)}</div>
                  </div>
                  {!op.correction && <div className="bold tnum">{formatMoney(op.value)}</div>}
                </a>
              ),
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function EmployeeHome({ me }: { me: Me }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greeting()} يا {firstName(me.displayName)}!</h1>
          <p>يلا نكمّل اليوم</p>
        </div>
      </div>
      <div className="stack">
        <div className="grid g2">
          {can(me, 'sell') && (
            <a className="tile primary" href="/sell" style={{ minHeight: 140 }}>
              <span className="ico"><Icon name="cart" size={26} /></span>
              <span style={{ fontSize: 22 }}>بيع<small>سجّل بيعة جديدة</small></span>
            </a>
          )}
          <a className="tile sun" href="/scan" style={{ minHeight: 140 }}>
            <span className="ico"><Icon name="barcode" size={26} /></span>
            <span style={{ fontSize: 22 }}>امسح<small>اعرف السعر والكمية</small></span>
          </a>
        </div>
        {can(me, 'dailyClose') && (
          <a className="card row between" href="/daily-close" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span className="row">
              <span className="tl-dot count"><Icon name="cash" size={18} /></span>
              <span><b>قفل اليوم</b><br /><span className="small muted">اعدّ الدرج قبل ما تمشي</span></span>
            </span>
            <Icon name="chev" />
          </a>
        )}
      </div>
    </>
  );
}
