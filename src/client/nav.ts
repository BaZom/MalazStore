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

/**
 * Menu groups (owner, 2026-12-26: "cluster the menu"), shared by the PC side menu and the phone's "more" page.
 * Home stays on top without a heading; a group with nothing this user may open is left out.
 */
const GROUPS: { label: string | null; paths: string[] }[] = [
  { label: null, paths: ['/'] },
  { label: 'البيع والدرج', paths: ['/sell', '/daily-close'] },
  { label: 'البضاعة', paths: ['/products', '/purchase', '/suppliers', '/stock-count'] },
  { label: 'المتابعة', paths: ['/alerts', '/history', '/reports', '/export'] },
  { label: 'الإدارة', paths: ['/employees'] },
];

export type NavGroup = { label: string | null; items: Screen[] };

/** What this user's side menu holds (export is reached from the reports; on the phone it's a tile on "more"). */
function sidePaths(me: Me): string[] {
  if (me.role === 'owner') return GROUPS.flatMap((g) => g.paths).filter((p) => p !== '/export');
  return [
    '/',
    can(me, 'sell') && '/sell',
    '/products',
    can(me, 'purchase') && '/purchase',
    can(me, 'stockCount') && '/stock-count',
    '/history',
    can(me, 'dailyClose') && '/daily-close',
  ].filter((p): p is string => !!p);
}

const grouped = (me: Me, paths: string[]): NavGroup[] =>
  GROUPS.map((g) => ({ label: g.label, items: list(me, g.paths.filter((p) => paths.includes(p))) })).filter((g) => g.items.length > 0);

/** Side menu (PC), in groups. */
export function sideNav(me: Me): NavGroup[] {
  return grouped(me, sidePaths(me));
}

/** Bottom bar (phone). */
export function bottomNav(me: Me): Screen[] {
  if (me.role === 'owner') return list(me, ['/', '/products', '/sell', '/reports', '/more']);
  return list(me, ['/', '/products', can(me, 'sell') && '/sell', '/history', can(me, 'dailyClose') && '/daily-close']);
}

/** The "more" page: the rest of the menu that isn't on the bottom bar (plus export for the owner), in the same groups. */
export function moreGroups(me: Me): NavGroup[] {
  const bottom = bottomNav(me).map((s) => s.path);
  const paths = [...sidePaths(me), ...(me.role === 'owner' ? ['/export'] : [])].filter((p) => !bottom.includes(p));
  return grouped(me, paths);
}

/** Whether this user may open the screen. Employees get their menu, scanning and "more"; the rest is the owner's. */
export function mayOpen(path: string, me: Me): boolean {
  if (me.role === 'owner') return true;
  return path === '/scan' || path === '/more' || sidePaths(me).includes(path);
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
