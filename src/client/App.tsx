import { useEffect, useState } from 'react';
import type { Me } from '../shared/permissions.ts';
import { api, ApiError, logout, takeLoggedOutNotice } from './api.ts';
import { Icon } from './Icon.tsx';
import { initials } from './names.ts';
import { bottomNav, mayOpen, screen, sideNav, type Screen } from './nav.ts';
import { Login } from './pages/Login.tsx';
import { Home } from './pages/Home.tsx';
import { Employees } from './pages/Employees.tsx';
import { More } from './pages/More.tsx';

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

/**
 * The current path. Clicks on the app's own links change it without reloading the page,
 * so moving between screens doesn't blank the page (no router library needed).
 */
function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.('a');
      if (!link || link.target || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      e.preventDefault();
      if (url.pathname === window.location.pathname) return;
      window.history.pushState(null, '', url.pathname);
      setPath(url.pathname);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPopState);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return path;
}

function Shell({ me }: { me: Me }) {
  const path = usePath();
  const bottom = bottomNav(me);
  const onBottom = bottom.some((s) => s.path === path);
  const role = me.role === 'owner' ? 'المالك' : 'موظف';
  const narrow = path === '/more' || (path === '/' && me.role === 'employee'); // as in the mockups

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
            <a key={s.path} className={`side-link${s.path === path ? ' on' : ''}`} href={s.path} aria-current={s.path === path ? 'page' : undefined}>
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
            onClick={logout}
          >
            <Icon name="logout" size={18} />
          </button>
        </div>
      </nav>

      <div className="main">
        <header className="topbar">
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
          <Page path={path} me={me} />
        </main>

        <nav className="bottom-nav" aria-label="التنقل" style={{ ['--n' as string]: bottom.length }}>
          {bottom.map((s) => {
            const on = s.path === path || (s.path === '/more' && !onBottom);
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
  const s = screen(path, me);
  if (!s) return <Message title="الصفحة دي مش موجودة" text="ارجع للرئيسية وكمّل من هناك." />;
  if (!mayOpen(path, me)) return <Message title={s.label} text="الصفحة دي لصاحب المحل بس." />;
  if (path === '/') return <Home me={me} />;
  if (path === '/employees') return <Employees />;
  if (path === '/more') return <More me={me} />;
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
