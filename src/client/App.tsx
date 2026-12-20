import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon.tsx';

// Owner navigation from the mockups. Pages arrive block by block; until then they show a placeholder.
type NavItem = { path: string; label: string; icon: IconName; block: number };

const NAV: (NavItem | 'sep')[] = [
  { path: '/', label: 'الرئيسية', icon: 'home', block: 1 },
  { path: '/sell', label: 'بيع', icon: 'cart', block: 4 },
  { path: '/purchase', label: 'شراء', icon: 'box', block: 3 },
  { path: '/products', label: 'المنتجات', icon: 'tag', block: 2 },
  { path: '/suppliers', label: 'المورّدين', icon: 'truck', block: 3 },
  { path: '/history', label: 'سجل العمليات', icon: 'list', block: 5 },
  { path: '/stock-count', label: 'الجرد', icon: 'clipboard', block: 5 },
  { path: '/alerts', label: 'التنبيهات', icon: 'bell', block: 5 },
  'sep',
  { path: '/reports', label: 'التقارير', icon: 'chart', block: 6 },
  { path: '/daily-close', label: 'قفل اليوم', icon: 'cash', block: 4 },
  { path: '/employees', label: 'الموظفين', icon: 'users', block: 1 },
];

const BOTTOM = ['/', '/products', '/sell', '/reports'];

const items = NAV.filter((n): n is NavItem => n !== 'sep');

export function App() {
  const path = window.location.pathname;
  const current = items.find((n) => n.path === path);
  const onBottom = BOTTOM.includes(path);

  return (
    <div className="app">
      <nav className="sidebar" aria-label="القائمة">
        <a className="side-brand" href="/">
          <span className="logo-bubble">ملاذ</span>
          <span className="t"><b>ملاذ ستور</b><small>MALAZ STORE</small></span>
        </a>
        {NAV.map((n, i) =>
          n === 'sep' ? (
            <div key={`sep-${i}`} className="side-sep" />
          ) : (
            <a key={n.path} className={`side-link${n.path === path ? ' on' : ''}`} href={n.path} aria-current={n.path === path ? 'page' : undefined}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </a>
          ),
        )}
      </nav>

      <div className="main">
        <header className="topbar">
          <a className="brand" href="/">
            <span className="logo-bubble" style={{ fontSize: 15 }}>ملاذ</span>
            <span>ملاذ ستور</span>
          </a>
        </header>

        <main className="page">{path === '/' ? <Home /> : <Placeholder item={current} />}</main>

        <nav className="bottom-nav" aria-label="التنقل" style={{ ['--n' as string]: 5 }}>
          {BOTTOM.map((p) => {
            const n = items.find((x) => x.path === p)!;
            return (
              <a key={p} href={p} className={`${p === '/sell' ? 'sell-tab ' : ''}${p === path ? 'on' : ''}`} aria-current={p === path ? 'page' : undefined}>
                <Icon name={n.icon} size={22} />
                <span>{n.label}</span>
              </a>
            );
          })}
          <a href="/more" className={!onBottom ? 'on' : ''}>
            <Icon name="grid" size={22} />
            <span>المزيد</span>
          </a>
        </nav>
      </div>
    </div>
  );
}

type Health = { ok: boolean; db: boolean };

function Home() {
  const [health, setHealth] = useState<Health | 'loading' | 'error'>('loading');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth, () => setHealth('error'));
  }, []);

  const ready = typeof health === 'object' && health.ok && health.db;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>أهلاً بيك في ملاذ ستور</h1>
          <p>الأساس جاهز. الشاشات هتيجي واحدة ورا التانية.</p>
        </div>
      </div>
      <div className={`alert ${ready ? 'a-ok' : health === 'loading' ? 'a-info' : 'a-bad'}`} role="status">
        <Icon name={ready ? 'check' : health === 'loading' ? 'info' : 'alert'} size={18} />
        <span>
          {ready ? 'السيرفر وقاعدة البيانات شغالين.' : health === 'loading' ? 'بنتأكد من السيرفر…' : 'السيرفر أو قاعدة البيانات مش شغالين.'}
        </span>
      </div>
    </div>
  );
}

function Placeholder({ item }: { item: NavItem | undefined }) {
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{item?.label ?? 'المزيد'}</h1>
          <p>{item ? `الصفحة دي جاية في بلوك ${item.block}.` : 'القائمة دي جاية مع تسجيل الدخول في بلوك 1.'}</p>
        </div>
      </div>
    </div>
  );
}
