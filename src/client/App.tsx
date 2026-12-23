import { useEffect, useState } from 'react';
import { can, type Me } from '../shared/permissions.ts';
import { api, ApiError, logout, takeLoggedOutNotice } from './api.ts';
import { Icon } from './Icon.tsx';
import { initials } from './names.ts';
import { backPath, bottomNav, mayOpen, navPath, productRoute, purchaseRoute, saleRoute, screen, sideNav, type Screen } from './nav.ts';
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
import { DailyClose } from './pages/DailyClose.tsx';

type State = { status: 'loading' } | { status: 'in'; me: Me } | { status: 'out'; notice: string | null } | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    api<{ user: Me }>('/api/me').then(
      ({ user }) => setState({ status: 'in', me: user }),
      (err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          setState({ status: 'out', notice: err.code === 'deactivated' ? err.message : takeLoggedOutNotice() });
        } else {
          setState({ status: 'error', message: err instanceof ApiError ? err.message : 'حصلت مشكلة. جرّب تاني.' });
        }
      },
    );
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
  return <Shell me={state.me} />;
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

function Shell({ me }: { me: Me }) {
  const location = useLocation();
  const path = location.split('?')[0]!;
  const lit = navPath(path);
  const back = backPath(path);
  const bottom = bottomNav(me);
  const onBottom = bottom.some((s) => s.path === lit);
  const role = me.role === 'owner' ? 'المالك' : 'موظف';
  const narrow = path === '/more' || path === '/scan' || purchaseRoute(path) !== null || saleRoute(path) !== null || (path === '/' && me.role === 'employee'); // as in the mockups

  return (
    <div className="app">
      <nav className="sidebar" aria-label="القائمة">
        <a className="side-brand" href="/">
          <span className="logo-bubble">ملاذ</span>
          <span className="t"><b>ملاذ ستور</b><small>MALAZ STORE</small></span>
        </a>
        {sideNav(me).map((s, i) =>
          s === 'sep' ? (
            <div key={`sep-${i}`} className="side-sep" />
          ) : (
            <a key={s.path} className={`side-link${s.path === lit ? ' on' : ''}`} href={s.path} aria-current={s.path === path ? 'page' : undefined}>
              <Icon name={s.icon} />
              <span>{s.label}</span>
            </a>
          ),
        )}
        <div className="side-user">
          <span className="avatar">{initials(me.displayName)}</span>
          <span>{me.displayName}<small>{role}</small></span>
          <button
            type="button"
            className="icon-btn"
            style={{ marginInlineStart: 'auto', width: 40, height: 40, background: 'transparent', borderColor: 'rgba(255,255,255,.2)', color: '#fff' }}
            aria-label="خروج"
            onClick={() => void logout(me.id)}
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
          <a className="user-chip" href="/more" aria-label={`${me.displayName} · المزيد`} style={{ textDecoration: 'none' }}>
            <span className="avatar">{initials(me.displayName)}</span>
          </a>
        </header>

        <main className={`page${narrow ? ' narrow-page' : ''}`}>
          <Page key={location} path={path} me={me} />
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
    return <SaleDone id={saleId} />;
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
  return <Placeholder screen={s} />;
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
