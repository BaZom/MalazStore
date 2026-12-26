// mockups/home-owner.html and home-employee.html — quick actions; the owner also gets today's sales, what
// should be in the drawer, the stock cards (pieces + value at cost) and the last operations (purchases and
// sales; block 03 decision 14, block 04 decision 18). Employees who sell get "my sales today". The profit
// card arrives with block 06. Block 05: returns in the last operations, and "محتاج انتباهك" (today not closed, unseen
// alerts, products running low).
// Block 04b: both homes list this device's unsent sales (refused ones in red: try again; the owner can also send
// another user's under the seller's name, or delete it after a confirm) and warn in red after 24 hours. Offline,
// the owner's numbers need the net; "بيعاتي النهارده" adds the employee's unsent sales of today.
import { useEffect, useState } from 'react';
import { formatAmount, formatMoney } from '../../shared/money.ts';
import { can, type Me } from '../../shared/permissions.ts';
import { alertCount, pieces, productCount, salesCount } from '../../shared/plural.ts';
import { returnNumber } from '../../shared/returns.ts';
import { purchaseNumber, saleNumber } from '../../shared/stock.ts';
import { cairoToday, type HomeSummary } from '../../shared/purchasing.ts';
import type { HomeDrawer, TodaySales } from '../../shared/sales.ts';
import { api, isOffline } from '../api.ts';
import { readOutbox, removeQueued, useStatus, visibleRecords } from '../device.ts';
import { Icon } from '../Icon.tsx';
import { recordTotal, type OutboxRecord } from '../offline.ts';
import { syncNow } from '../sync.ts';
import { firstName } from '../names.ts';
import { alertTitle } from './Alerts.tsx';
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
      <Unsent me={me} />
      <OwnerSummary />
    </>
  );
}

function OwnerSummary() {
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const { online } = useStatus();
  const load = () =>
    api<HomeSummary>('/api/home').then(
      (r) => {
        setSummary(r);
        setLoadError(null);
        setOffline(false);
      },
      (err: unknown) => (isOffline(err) ? setOffline(true) : setLoadError(errorText(err))),
    );
  useLoadOnReturn(load);
  useEffect(() => {
    if (online && offline) void load(); // the net is back
  }, [online]);
  if (offline && !summary) {
    return <div className="alert a-info" style={{ marginTop: 16 }}><Icon name="wifioff" size={18} /><span>الأرقام دي محتاجة نت. البيع والبحث والمسح شغالين من غير نت.</span></div>;
  }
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
      <div className="split">
        <section className="card">
          <div className="card-head"><h2>آخر العمليات</h2><a href="/history" className="small" style={{ textDecoration: 'none' }}>كل العمليات</a></div>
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
                ) : op.kind === 'return' ? (
                  <a className="tl-item" key={op.id} href={`/sales/${op.saleId}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                    <span className="tl-dot ret"><Icon name="ret" size={18} /></span>
                    <div style={{ flex: 1 }}>
                      <div className="bold">مرتجع <span className="ltr">{returnNumber(op.number)}</span> · {op.byName}</div>
                      <div className="small muted">{op.names.join(' + ')} · {count(op.pieces)} · من البيعة <span className="ltr">{saleNumber(op.saleNumber)}</span> · {timeWhen(op.at)}</div>
                    </div>
                    <div className="bold tnum"><span className="ltr">−</span>{formatMoney(op.total)}</div>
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
        <aside className="stack">
          <Attention summary={summary} />
        </aside>
      </div>
    </div>
  );
}

/** "محتاج انتباهك" (mockups/home-owner.html): today not closed yet, unseen alerts (block 05), products running low. */
function Attention({ summary }: { summary: HomeSummary }) {
  const { drawer, attention } = summary;
  const moved = drawer.saleCount > 0 || drawer.cashOut > 0 || drawer.cashRefunds > 0;
  const { alerts, low } = attention;
  return (
    <section className="card">
      <h2 style={{ marginBottom: 12 }}>محتاج انتباهك</h2>
      <div className="stack tight">
        {!drawer.closed && moved && (
          <div className="alert a-warn">
            <Icon name="cash" size={18} />
            <span><b>اليوم لسه ماتقفلش.</b> اعدّ الدرج قبل ما تمشي. <a href="/daily-close">اقفل اليوم</a></span>
          </div>
        )}
        {alerts.unseen > 0 ? (
          <div className="alert a-warn">
            <Icon name="bell" size={18} />
            <span>
              <b>عندك {alertCount(alerts.unseen)} محتاجة مراجعة.</b> <a href="/alerts">افتح التنبيهات</a>
              {alerts.top.map((a) => (
                <span key={`${a.kind}-${a.sourceId}`} className="small" style={{ display: 'block', marginTop: 4 }}>• {alertTitle(a)}</span>
              ))}
            </span>
          </div>
        ) : (
          <div className="alert a-ok"><Icon name="check" size={18} /><span>مفيش تنبيهات جديدة.</span></div>
        )}
        {low.map((p) => (
          <a key={p.id} className="alert a-warn" href={`/products/${p.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <Icon name="alert" size={18} />
            <span><b>{p.name}</b> {p.onHand > 0 ? `فاضل منه ${pieces(p.onHand)} بس.` : 'خلص.'}</span>
          </a>
        ))}
      </div>
    </section>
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
        <Unsent me={me} />
        {can(me, 'sell') && <MySales me={me} />}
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

/** Employee home: "بيعاتي النهارده" = the server's count + this device's unsent sales of today (block 04b). */
function MySales({ me }: { me: Me }) {
  const [mine, setMine] = useState<TodaySales | null>(null);
  const { version } = useStatus(); // a sale was queued or sent: the numbers move
  const load = () => api<TodaySales>('/api/home/mine').then(setMine, () => {});
  useLoadOnReturn(load);
  useEffect(() => void load(), [version]);
  const today = cairoToday();
  const unsent = readOutbox().filter((r) => r.userId === me.id && cairoToday(new Date(r.body.createdAt)) === today);
  const unsentTotal = unsent.reduce((sum, r) => sum + recordTotal(r), 0);
  if (!mine && unsent.length === 0) return null;
  const n = (mine?.count ?? 0) + unsent.length;
  const sub = unsent.length === 0 ? null : !mine ? 'دي اللي على الجهاز بس. الباقي محتاج نت.' : unsent.length === 1 ? 'منهم واحدة لسه متبعتتش' : `منهم ${unsent.length} لسه متبعتوش`;
  return (
    <div className="grid g2">
      <div className="card stat">
        <div className="label">بيعاتي النهارده</div>
        <div className="value" style={{ fontSize: 24 }}>{n === 0 ? 'لسه مفيش' : salesCount(n)}</div>
        {sub && <div className="sub">{sub}</div>}
      </div>
      <div className="card stat"><div className="label">إجمالي بيعاتي</div><div className="value">{formatAmount((mine?.total ?? 0) + unsentTotal)} <span className="unit">ج.م.</span></div></div>
    </div>
  );
}

/** "بيعات على الجهاز ده لسه متبعتتش" (block 04b): own ones; the owner sees every sale on the device. */
function Unsent({ me }: { me: Me }) {
  const { late, online } = useStatus(); // also re-renders when the outbox changes
  const [busy, setBusy] = useState(false);
  const records = visibleRecords();
  if (records.length === 0 && !late) return null;

  async function retry(r: OutboxRecord) {
    setBusy(true);
    await syncNow([r.id]);
    setBusy(false);
  }

  function drop(r: OutboxRecord) {
    if (!window.confirm(`تمسح البيعة دي (${formatMoney(recordTotal(r))} باسم ${r.userName}) من الجهاز؟ مش هتتسجل في السيستم خالص، ولو البضاعة اتباعت فعلاً سجّلها تاني بالشكل الصح.`)) return;
    removeQueued(r.id);
  }

  return (
    <section className="card stack" style={{ marginTop: 16 }}>
      {late && (
        <div className="alert a-bad" role="alert">
          <Icon name="alert" size={18} />
          <span>فيه بيعات على الجهاز ده بقالها أكتر من يوم متبعتتش. وصّل النت وافتح البرنامج.</span>
        </div>
      )}
      {records.length > 0 && (
        <>
          <div className="card-head"><h2>بيعات على الجهاز ده لسه متبعتتش</h2><span className="small muted">{salesCount(records.length)}</span></div>
          <div className="timeline">
            {records.map((r) => {
              const names = r.body.lines.map((l) => r.show[l.productId]?.name ?? '—');
              const pieces = r.body.lines.reduce((n, l) => n + l.qty, 0);
              const refused = r.status === 'refused';
              return (
                <div className="tl-item" key={r.id} style={refused ? { color: 'var(--bad)' } : undefined}>
                  <span className="tl-dot sale"><Icon name={refused ? 'alert' : 'wifioff'} size={18} /></span>
                  <div style={{ flex: 1 }}>
                    <a className="bold" href={`/sales/${r.id}`} style={{ color: 'inherit' }}>
                      {names.join(' + ')}
                    </a>
                    <div className="small muted">
                      {count(pieces)} · {timeWhen(r.body.createdAt)}
                      {r.userId !== me.id && ` · باسم ${r.userName}`}
                    </div>
                    {refused && (
                      <div className="stack tight" style={{ marginTop: 6 }}>
                        <span className="small" style={{ color: 'var(--bad)' }}>السيستم رفضها: {r.error ?? 'من غير سبب'}</span>
                        <span className="row" style={{ gap: 6 }}>
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy || !online} onClick={() => void retry(r)}>
                            {r.userId === me.id ? 'جرّب تاني' : 'ابعتها باسم البائع'}
                          </button>
                          {me.role === 'owner' && (
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => drop(r)}>
                              <Icon name="x" size={16} />
                              امسحها
                            </button>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="bold tnum">{formatMoney(recordTotal(r))}</div>
                </div>
              );
            })}
          </div>
          <p className="small muted">بتتبعت لوحدها أول ما النت يرجع{me.role === 'owner' ? '؛ بيعات موظف تاني بتتبعت لما هو يدخل من الجهاز ده (أو باسمه لو حسابه متوقف)' : ''}.</p>
        </>
      )}
    </section>
  );
}
