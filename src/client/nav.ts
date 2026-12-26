// Screens and who sees them (mockups/assets/malaz.js NAV / BOTTOM). Screens arrive block by block;
// until then they show a placeholder.
import { can, type Me } from '../shared/permissions.ts';
import type { IconName } from './Icon.tsx';

export type Screen = { path: string; label: string; icon: IconName; block: number };

const SCREENS: Screen[] = [
  { path: '/', label: 'الرئيسية', icon: 'home', block: 1 },
  { path: '/sell', label: 'بيع', icon: 'cart', block: 4 },
  { path: '/purchase', label: 'شراء', icon: 'box', block: 3 },
  { path: '/products', label: 'المنتجات', icon: 'tag', block: 2 },
  { path: '/scan', label: 'امسح باركود', icon: 'barcode', block: 2 },
  { path: '/suppliers', label: 'المورّدين', icon: 'truck', block: 3 },
  { path: '/history', label: 'سجل العمليات', icon: 'list', block: 5 },
  { path: '/stock-count', label: 'الجرد', icon: 'clipboard', block: 5 },
  { path: '/alerts', label: 'التنبيهات', icon: 'bell', block: 5 },
  { path: '/reports', label: 'التقارير', icon: 'chart', block: 6 },
  { path: '/export', label: 'تصدير التقرير', icon: 'download', block: 6 },
  { path: '/daily-close', label: 'قفل اليوم', icon: 'cash', block: 4 },
  { path: '/employees', label: 'الموظفين', icon: 'users', block: 1 },
  { path: '/more', label: 'المزيد', icon: 'grid', block: 1 },
];

export function screen(path: string, me: Me): Screen | undefined {
  const s = SCREENS.find((x) => x.path === path);
  // Employees see only their own operations in the history.
  return s && me.role === 'employee' && s.path === '/history' ? { ...s, label: 'عملياتي' } : s;
}

const list = (me: Me, paths: (string | false)[]) => paths.filter((p): p is string => !!p).map((p) => screen(p, me)!);

/** Side menu (PC). 'sep' draws a divider. */
export function sideNav(me: Me): (Screen | 'sep')[] {
  if (me.role === 'owner') {
    return [
      ...list(me, ['/', '/sell', '/purchase', '/products', '/suppliers', '/history', '/stock-count', '/alerts']),
      'sep',
      ...list(me, ['/reports', '/daily-close', '/employees']),
    ];
  }
  return list(me, [
    '/',
    can(me, 'sell') && '/sell',
    '/products',
    can(me, 'purchase') && '/purchase',
    can(me, 'stockCount') && '/stock-count',
    '/history',
    can(me, 'dailyClose') && '/daily-close',
  ]);
}

/** Bottom bar (phone). */
export function bottomNav(me: Me): Screen[] {
  if (me.role === 'owner') return list(me, ['/', '/products', '/sell', '/reports', '/more']);
  return list(me, ['/', '/products', can(me, 'sell') && '/sell', '/history', can(me, 'dailyClose') && '/daily-close']);
}

/** Tiles on the "more" page: the rest of the side menu that isn't on the bottom bar. */
export function moreTiles(me: Me): Screen[] {
  if (me.role === 'owner') {
    return list(me, ['/purchase', '/suppliers', '/history', '/stock-count', '/alerts', '/daily-close', '/employees', '/export']);
  }
  const bottom = bottomNav(me).map((s) => s.path);
  return sideNav(me).filter((s): s is Screen => s !== 'sep' && !bottom.includes(s.path));
}

/** Whether this user may open the screen. Employees get their menu, scanning and "more"; the rest is the owner's. */
export function mayOpen(path: string, me: Me): boolean {
  if (me.role === 'owner') return true;
  return path === '/scan' || path === '/more' || sideNav(me).some((s) => s !== 'sep' && s.path === path);
}

/** Product screens under /products: new, barcode stickers, a product, its edit form, its price history. */
export type ProductRoute = { kind: 'new' } | { kind: 'stickers' } | { kind: 'detail' | 'edit' | 'history'; id: string };

export function productRoute(path: string): ProductRoute | null {
  if (path === '/products/new') return { kind: 'new' };
  if (path === '/products/stickers') return { kind: 'stickers' };
  const m = /^\/products\/([0-9a-f-]{36})(?:\/(edit|history))?$/i.exec(path);
  if (!m) return null;
  return { kind: (m[2] as 'edit' | 'history' | undefined) ?? 'detail', id: m[1]! };
}

/** A saved purchase (its done page): /purchases/<id>. */
export function purchaseRoute(path: string): string | null {
  return /^\/purchases\/([0-9a-f-]{36})$/i.exec(path)?.[1] ?? null;
}

/** A saved sale (its done page): /sales/<id>. */
export function saleRoute(path: string): string | null {
  return /^\/sales\/([0-9a-f-]{36})$/i.exec(path)?.[1] ?? null;
}

/** A sale's printable receipt: /sales/<id>/receipt (receipts, owner 2026-12-26). */
export function receiptRoute(path: string): string | null {
  return /^\/sales\/([0-9a-f-]{36})\/receipt$/i.exec(path)?.[1] ?? null;
}

/** Stock count screens (block 05): the open count's review (mockups/stock-count-review.html) or a saved count: /stock-count/<id>. */
export type CountRoute = { kind: 'review' } | { kind: 'detail'; id: string };

export function countRoute(path: string): CountRoute | null {
  if (path === '/stock-count/review') return { kind: 'review' };
  const id = /^\/stock-count\/([0-9a-f-]{36})$/i.exec(path)?.[1];
  return id ? { kind: 'detail', id } : null;
}

/** A new return (block 05, mockups/return.html), optionally ?sale=<id>. Needs the net: not in App's worksOffline. */
export const RETURN_PATH = '/returns/new';

/** The menu entry that is lit: product screens and scanning belong to "المنتجات", saved purchases to "شراء", saved sales to "بيع", count screens to "الجرد" (as in the mockups). */
export function navPath(path: string): string {
  if (path === '/scan' || path.startsWith('/products/')) return '/products';
  if (path.startsWith('/purchases/')) return '/purchase';
  if (path.startsWith('/sales/')) return '/sell';
  if (path === RETURN_PATH) return '/history'; // mockups/return.html: data-nav="history"
  if (path.startsWith('/stock-count/')) return '/stock-count'; // mockups/stock-count-review.html: data-nav="stock-count"
  return path;
}

/** Where the topbar's back arrow goes (mockups: data-back), or null for top-level screens. */
export function backPath(path: string): string | null {
  if (path === RETURN_PATH) return '/history';
  const count = countRoute(path);
  if (count) return count.kind === 'review' ? '/stock-count' : '/history';
  if (path === '/scan' || path === '/products/new' || path === '/products/stickers') return '/products';
  const r = productRoute(path);
  if (!r || r.kind === 'new' || r.kind === 'stickers') return null;
  return r.kind === 'detail' ? '/products' : `/products/${r.id}`;
}

/** Moves to another screen without reloading (App listens to popstate). */
export function navigate(to: string) {
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}
