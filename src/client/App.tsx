import { useEffect, useState } from 'react';
import { can, type Me } from '../shared/permissions.ts';
import { waitingSales } from '../shared/plural.ts';
import { api, ApiError, isOffline, takeLoggedOutNotice } from './api.ts';
import { clearSession, readSession, runUpdate, saveSession, useStatus } from './device.ts';
import { sessionUsable } from './offline.ts';
import { checkMe, finishPendingLogout, logout, startSync, syncNow } from './sync.ts';
import { Icon } from './Icon.tsx';
import { initials } from './names.ts';
import { backPath, bottomNav, countRoute, mayOpen, navPath, productRoute, purchaseRoute, receiptRoute, RETURN_PATH, saleRoute, screen, sideNav, type Screen } from './nav.ts';
import { Login } from './pages/Login.tsx';
import { Home } from './pages/Home.tsx';
import { Employees } from './pages/Employees.tsx';
import { More } from './pages/More.tsx';
import { Products } from './pages/Products.tsx';
import { ProductPage } from './pages/Product.tsx';
import { ProductForm } from './pages/ProductForm.tsx';
import { PriceHistory } from './pages/PriceHistory.tsx';
import { Stickers } from './pages/Stickers.tsx';
import { Scan } from './pages/Scan.tsx';
import { Purchase } from './pages/Purchase.tsx';
import { PurchaseDone } from './pages/PurchaseDone.tsx';
import { Suppliers } from './pages/Suppliers.tsx';
import { Sell } from './pages/Sell.tsx';
import { SaleDone } from './pages/SaleDone.tsx';
import { Receipt } from './pages/Receipt.tsx';
import { DailyClose } from './pages/DailyClose.tsx';
import { ReturnPage } from './pages/Return.tsx';
import { CountReview, StockCount } from './pages/StockCount.tsx';
import { History } from './pages/History.tsx';
import { Alerts } from './pages/Alerts.tsx';

type State = { status: 'loading' } | { status: 'in'; me: Me } | { status: 'out'; notice: string | null } | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    (async () => {
      // Block 04b: a logout made offline is finished before anything else; until then the app stays logged out.
      if (!(await finishPendingLogout())) return setState({ status: 'out', notice: null });
      try {
        const { user } = await api<{ user: Me }>('/api/me', { timeoutMs: 10_000 });
        saveSession(user);
        setState({ status: 'in', me: user });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
          setState({ status: 'out', notice: err.code === 'deactivated' ? err.message : takeLoggedOutNotice() });
        } else if (isOffline(err)) {
          // Decision 22: offline, continue a session the server checked within 12 hours; otherwise login needs the net.
          const snapshot = readSession();
          setState(snapshot && sessionUsable(snapshot, Date.now()) ? { status: 'in', me: snapshot.me } : { status: 'out', notice: null });
        } else {
          setState({ status: 'error', message: err instanceof ApiError ? err.message : 'حصلت مشكلة. جرّب تاني.' });
        }
      }
    })();
  }, []);

  if (state.status === 'loading') return null;
  if (state.status === 'out') return <Login notice={state.notice} />;
  if (state.status === 'error') {
    return (
      <main className="page narrow-page">
        <div className="alert a-bad" role="alert">
          <Icon name="alert" size={18} />
          <span>{state.message}</span>
        </div>
      </main>
    );
  }
  return <Shell me={state.me} onMe={(me) => setState({ status: 'in', me })} />;
}

const today = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const here = () => window.location.pathname + window.location.search;

/**
 * The current path and query (e.g. /products/new?barcode=…). Clicks on the app's own links change it
 * without reloading the page, so moving between screens doesn't blank the page (no router library needed).
 */
function useLocation() {
  const [location, setLocation] = useState(here);
  useEffect(() => {
    const onPopState = () => setLocation(here());
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a');
      if (!link || link.target || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      e.preventDefault();
      const to = url.pathname + url.search;
      if (to === here()) return;
      window.history.pushState(null, '', to);
      setLocation(to);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPopState);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return location;
}

/** Screens that work offline (BUILD_PLAN §2: sell, search, scan, view stock); the rest need the net. */
function worksOffline(path: string): boolean {
  if (['/', '/sell', '/products', '/scan', '/more'].includes(path) || saleRoute(path) !== null || receiptRoute(path) !== null) return true;
  return productRoute(path)?.kind === 'detail';
}

/** Block 04b decision 7: offline past the 12 hours, the app locks (a sale being confirmed still finishes). */
function useLocked(online: boolean): boolean {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return !online && !sessionUsable(readSession(), now);
}

function Shell({ me, onMe }: { me: Me; onMe: (me: Me) => void }) {
  const status = useStatus();
  const locked = useLocked(status.online);
  useEffect(() => {
    const stop = startSync(me, onMe);
    if (status.online) void syncNow();
    return stop;
  }, [me.id]); // one sync per user; a changed me (permissions) comes back through onMe
  const location = useLocation();
  const path = location.split('?')[0]!;
  const lit = navPath(path);
  const back = backPath(path);
  const bottom = bottomNav(me);
  const onBottom = bottom.some((s) => s.path === lit);
  const role = me.role === 'owner' ? 'المالك' : 'موظف';
  const narrow =
    path === '/more' ||
    path === '/scan' ||
    path === '/alerts' ||
    purchaseRoute(path) !== null ||
    saleRoute(path) !== null ||
    receiptRoute(path) !== null ||
    countRoute(path) !== null ||
    (path === '/' && me.role === 'employee'); // as in the mockups

  return (
    <div className="app">
      <nav className="sidebar" aria-label="القائمة">
        <a className="side-brand" href="/">
          <span className="logo-bubble">ملاذ</span>
          <span className="t"><b>ملاذ ستور</b><small>MALAZ STORE</small></span>
        </a>
        {sideNav(me).map((g) => (
          <div key={g.label ?? 'top'} className="side-group" role="group" aria-label={g.label ?? undefined}>
            {g.label && <div className="side-label">{g.label}</div>}
            {g.items.map((s) => (
              <a key={s.path} className={`side-link${s.path === lit ? ' on' : ''}`} href={s.path} aria-current={s.path === path ? 'page' : undefined}>
                <Icon name={s.icon} />
                <span>{s.label}</span>
              </a>
            ))}
          </div>
        ))}
        <div className="side-user">
          <span className="avatar">{initials(me.displayName)}</span>
          <span>{me.displayName}<small>{role}</small></span>
          <button
            type="button"
            className="icon-btn"
            style={{ marginInlineStart: 'auto', width: 40, height: 40, background: 'transparent', borderColor: 'rgba(255,255,255,.2)', color: '#fff' }}
            aria-label="خروج"
            onClick={() => void logout(me)}
          >
            <Icon name="logout" size={18} />
          </button>
        </div>
      </nav>

      <div className="main">
        <header className="topbar">
          {back && (
            <a className="back" href={back} aria-label="رجوع">
              <Icon name="back" />
            </a>
          )}
          <a className="brand" href="/">
            <span className="logo-bubble" style={{ fontSize: 15 }}>ملاذ</span>
            <span>ملاذ ستور</span>
          </a>
          <span className="day">{today.format(new Date())}</span>
          <span className="spacer" />
          <span className="sync" role="status">
            <Icon name={status.online ? 'cloud' : 'wifioff'} size={16} />
            <span>{status.online ? 'متصل' : 'أوفلاين'}{status.pending > 0 && ` · ${status.pending} مستنية`}</span>
          </span>
          <a className="user-chip" href="/more" aria-label={`${me.displayName} · المزيد`} style={{ textDecoration: 'none' }}>
            <span className="avatar">{initials(me.displayName)}</span>
          </a>
        </header>

        <div className="offline-banner" role="status">
          <Icon name="wifioff" />
          <span>النت فاصل؟ ولا يهمك، بنحفظ البيعات على الجهاز وهنبعتها أول ما يرجع.</span>
          {status.pending > 0 && <span className="badge" style={{ background: '#fff', color: 'var(--aub)' }}>{waitingSales(status.pending)}</span>}
        </div>
        {status.updateReady && (
          <div className="offline-banner" role="status" style={{ display: 'flex', background: 'var(--info-s)' }}>
            <Icon name="refresh" />
            <span>فيه نسخة جديدة من البرنامج.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={runUpdate}>حدّث</button>
          </div>
        )}

        <main className={`page${narrow ? ' narrow-page' : ''}`}>
          {locked ? (
            <Locked />
          ) : !status.online && !worksOffline(path) ? (
            <Message title="محتاجة نت" text="الصفحة دي محتاجة نت. البيع والبحث والمسح شغالين من غير نت." />
          ) : (
            <Page key={location} path={path} me={me} />
          )}
        </main>

        <nav className="bottom-nav" aria-label="التنقل" style={{ ['--n' as string]: bottom.length }}>
          {bottom.map((s) => {
            const on = s.path === lit || (s.path === '/more' && !onBottom);
            return (
              <a key={s.path} href={s.path} className={`${s.path === '/sell' ? 'sell-tab ' : ''}${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined}>
                <Icon name={s.icon} size={22} />
                <span>{s.label}</span>
              </a>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

function Page({ path, me }: { path: string; me: Me }) {
  const product = productRoute(path);
  if (product) {
    if (product.kind === 'history' && me.role !== 'owner') return <Message title="تاريخ الأسعار" text="الصفحة دي لصاحب المحل بس." />;
    if ((product.kind === 'new' || product.kind === 'edit') && !can(me, 'addProducts')) {
      return <Message title="المنتجات" text="مش مسموحلك تضيف أو تعدّل منتجات. كلّم صاحب المحل." />;
    }
    if (product.kind === 'new') return <ProductForm me={me} />;
    if (product.kind === 'stickers') return <Stickers />;
    if (product.kind === 'edit') return <ProductForm me={me} id={product.id} />;
    if (product.kind === 'history') return <PriceHistory me={me} id={product.id} />;
    return <ProductPage me={me} id={product.id} />;
  }
  const purchaseId = purchaseRoute(path);
  if (purchaseId) {
    if (!can(me, 'purchase')) return <Message title="الشراء" text="مش مسموحلك تسجّل شراء. كلّم صاحب المحل." />;
    return <PurchaseDone me={me} id={purchaseId} />;
  }
  const saleId = saleRoute(path);
  if (saleId) {
    if (!can(me, 'sell')) return <Message title="البيع" text="مش مسموحلك تبيع. كلّم صاحب المحل." />;
    return <SaleDone me={me} id={saleId} />;
  }
  const receiptId = receiptRoute(path);
  if (receiptId) {
    if (!can(me, 'sell')) return <Message title="البيع" text="مش مسموحلك تبيع. كلّم صاحب المحل." />;
    return <Receipt id={receiptId} />;
  }
  const count = countRoute(path);
  if (count) {
    if (!can(me, 'stockCount')) return <Message title="الجرد" text="مش مسموحلك تجرد. كلّم صاحب المحل." />;
    return count.kind === 'review' ? <CountReview me={me} /> : <CountReview key={count.id} me={me} id={count.id} />;
  }
  if (path === RETURN_PATH) {
    if (!can(me, 'return')) return <Message title="مرتجع" text="مش مسموحلك تسجّل مرتجع. كلّم صاحب المحل." />;
    return <ReturnPage />;
  }
  const s = screen(path, me);
  if (!s) return <Message title="الصفحة دي مش موجودة" text="ارجع للرئيسية وكمّل من هناك." />;
  if (!mayOpen(path, me)) return <Message title={s.label} text="الصفحة دي لصاحب المحل بس." />;
  if (path === '/') return <Home me={me} />;
  if (path === '/employees') return <Employees />;
  if (path === '/more') return <More me={me} />;
  if (path === '/products') return <Products me={me} />;
  if (path === '/scan') return <Scan me={me} />;
  if (path === '/purchase') return <Purchase me={me} />;
  if (path === '/suppliers') return <Suppliers />;
  if (path === '/sell') return <Sell me={me} />;
  if (path === '/daily-close') return <DailyClose />;
  if (path === '/history') return <History me={me} />;
  if (path === '/stock-count') return <StockCount me={me} />;
  if (path === '/alerts') return <Alerts />;
  return <Placeholder screen={s} />;
}

/** Offline for more than 12 hours since the last check: the cart and the unsent sales stay on the device. */
function Locked() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="card stack" style={{ textAlign: 'center', alignItems: 'center' }}>
      <Icon name="lock" size={40} />
      <h1>وصّل النت عشان تكمّل</h1>
      <p className="muted">بقالك أكتر من 12 ساعة من غير نت. السلة والبيعات اللي على الجهاز محفوظة، وهتتبعت أول ما النت يرجع.</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void checkMe().finally(() => setBusy(false));
        }}
      >
        <Icon name="refresh" />
        {busy ? 'لحظة…' : 'جرّب تاني'}
      </button>
    </div>
  );
}

function Placeholder({ screen }: { screen: Screen }) {
  return <Message title={screen.label} text={`الصفحة دي جاية في بلوك ${screen.block}.`} />;
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </div>
  );
}
