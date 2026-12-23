// mockups/home-owner.html and home-employee.html — quick actions; the owner also gets today's sales, what
// should be in the drawer, the stock cards (pieces + value at cost) and the last operations (purchases and
// sales; block 03 decision 14, block 04 decision 18). Employees who sell get "my sales today". The profit
// card arrives with block 06.
import { useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { productCount, salesCount } from '../../shared/plural.ts';
import { purchaseNumber, saleNumber } from '../../shared/stock.ts';
import type { HomeSummary } from '../../shared/purchasing.ts';
import type { HomeDrawer, TodaySales } from '../../shared/sales.ts';
import { api } from '../api.ts';
import { Icon } from '../Icon.tsx';
import { firstName } from '../names.ts';
import { count, dayMonth, errorText, NoticeBox, timeWhen, useLoadOnReturn } from '../ui.tsx';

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
  useLoadOnReturn(() => {
    api<HomeSummary>('/api/home').then((r) => { setSummary(r); setLoadError(null); }, (err: unknown) => setLoadError(errorText(err)));
  });
  if (loadError) return <div style={{ marginTop: 16 }}><NoticeBox notice={{ kind: 'bad', text: loadError }} /></div>;
  if (!summary) return null;
  const { stock, operations, today, drawer } = summary;

  return (
    <div className="stack" style={{ marginTop: 16 }}>
      <div className="grid g4">
        <div className="card stat">
          <div className="label">مبيعات النهارده</div>
          <div className="value">{formatAmount(today.total)} <span className="unit">ج.م.</span></div>
          <div className="sub">{today.count === 0 ? 'لسه مفيش بيعات' : salesCount(today.count)}</div>
        </div>
        <DrawerCard drawer={drawer} />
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
          <div className="empty small">
            لسه مفيش عمليات. سجّل <a href="/purchase">شراء</a> (البضاعة اللي في المحل من قبل السيستم بتتسجل شراء بتاريخها القديم) أو <a href="/sell">بيعة</a>.
          </div>
        ) : (
          <div className="timeline">
            {operations.map((op) =>
              op.kind === 'sale' ? (
                <a className="tl-item" key={op.id} href={`/sales/${op.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className="tl-dot sale"><Icon name="cart" size={18} /></span>
                  <div style={{ flex: 1 }}>
                    <div className="bold">بيعة <span className="ltr">{saleNumber(op.number)}</span> · {op.byName} {op.flagged && <span className="badge b-low">تنبيه</span>}</div>
                    <div className="small muted">{op.names.join(' + ')} · {count(op.pieces)} · {timeWhen(op.at)}</div>
                  </div>
                  <div className="bold tnum">{formatMoney(op.total)}</div>
                </a>
              ) : (
              <a className="tl-item" key={op.id} href={`/purchases/${op.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="tl-dot buy"><Icon name="box" size={18} /></span>
                <div style={{ flex: 1 }}>
                  <div className="bold">شراء <span className="ltr">{purchaseNumber(op.number)}</span> · {op.byName} {op.cancelled && <span className="badge b-out">اتلغى</span>}</div>
                  <div className="small muted">{op.names.join(' + ')} · {count(op.pieces)} · {op.supplierName ? `من ${op.supplierName}` : 'المورّد: مش فاكر'} · {dayMonth(op.purchasedOn)}</div>
                </div>
                <div className="bold tnum" style={op.cancelled ? { textDecoration: 'line-through' } : undefined}>{formatMoney(op.total)}</div>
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
        {can(me, 'sell') && <MySales />}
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

/** "المفروض في الدرج" today: the daily close's own numbers. */
function DrawerCard({ drawer }: { drawer: HomeDrawer }) {
  if (drawer.closed) {
    return (
      <a className="card stat" href="/daily-close" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="label">الدرج</div>
        <div className="value" style={{ fontSize: 22 }}>اليوم اتقفل</div>
        <div className="sub">اتسلّم {formatMoney(drawer.closed.handOver)} · فكة {formatAmount(drawer.closed.floatLeft)}</div>
      </a>
    );
  }
  const parts = [
    drawer.openingFloat !== null && `${formatAmount(drawer.openingFloat)} أول اليوم`,
    `${formatAmount(drawer.cashSales)} كاش`,
    drawer.cashOut > 0 && `− ${formatAmount(drawer.cashOut)} للمورّدين`,
  ].filter(Boolean);
  return (
    <a className="card stat" href="/daily-close" style={{ textDecoration: 'none', color: 'inherit' }}>
      <div className="label">المفروض في الدرج</div>
      {drawer.expected === null ? (
        <>
          <div className="value">{formatAmount(drawer.cashSales - drawer.cashOut)} <span className="unit">ج.م. + الفكة</span></div>
          <div className="sub">الفكة بتتكتب في أول قفل يوم</div>
        </>
      ) : (
        <>
          <div className="value">{formatAmount(drawer.expected)} <span className="unit">ج.م.</span></div>
          <div className="sub">{parts.join(' + ').replace('+ −', '−')}</div>
        </>
      )}
    </a>
  );
}

/** Employee home: "بيعاتي النهارده". */
function MySales() {
  const [mine, setMine] = useState<TodaySales | null>(null);
  useLoadOnReturn(() => {
    api<TodaySales>('/api/home/mine').then(setMine, () => {});
  });
  if (!mine) return null;
  return (
    <div className="grid g2">
      <div className="card stat"><div className="label">بيعاتي النهارده</div><div className="value" style={{ fontSize: 24 }}>{mine.count === 0 ? 'لسه مفيش' : salesCount(mine.count)}</div></div>
      <div className="card stat"><div className="label">إجمالي بيعاتي</div><div className="value">{formatAmount(mine.total)} <span className="unit">ج.م.</span></div></div>
    </div>
  );
}
