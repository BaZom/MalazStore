// Parked sales (owner 2026-12-26): a customer is still deciding, so the seller parks the cart, serves the next
// customer, then picks it up again. A parked sale is only a note on this device for this user: nothing is held,
// stock changes only when the sale is saved. Kept under the draft prefix with the user id last, so logout's
// clearDrafts() forgets them too. Ones from before today (Cairo) are deleted when the sell page opens.
import { formatMoney, parsePounds } from '../shared/money.ts';
import { hours, minutes, pieces } from '../shared/plural.ts';
import { cairoToday } from '../shared/purchasing.ts';
import { StorageFullError } from './device.ts';
import { draftKey } from './draft.ts';

export type SaleLine = { id: string; productId: string; qty: string; price: string };

/** The sell page's cart as kept on the device. `cash` is used once typed or picked; until then it follows the total. */
export type SaleDraft = { id: string; lines: SaleLine[]; cash: string; cashTouched: boolean; newProduct: boolean };

export type ParkedSale = { draft: SaleDraft; name: string; parkedAt: string };

export const NAME_MAX = 40;

const parkedKey = (userId: string) => draftKey('parked-sales', userId);

/** Newest first. An unreadable list counts as empty. */
export function readParked(userId: string): ParkedSale[] {
  try {
    const raw = localStorage.getItem(parkedKey(userId));
    const list: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(list) ? (list as ParkedSale[]).filter((p) => p && p.draft && Array.isArray(p.draft.lines)) : [];
  } catch {
    return [];
  }
}

/** Throws StorageFullError when the browser refuses; then nothing changed. */
export function saveParked(userId: string, list: ParkedSale[]) {
  try {
    if (list.length === 0) localStorage.removeItem(parkedKey(userId));
    else localStorage.setItem(parkedKey(userId), JSON.stringify(list));
  } catch {
    throw new StorageFullError();
  }
}

/** Keeps the ones parked today (Cairo day); older or undated ones go. */
export function todaysOnly(list: ParkedSale[], now = new Date()): ParkedSale[] {
  const today = cairoToday(now);
  return list.filter((p) => {
    const at = new Date(p.parkedAt);
    return !Number.isNaN(at.getTime()) && cairoToday(at) === today;
  });
}

/** For the logout confirm: this user's parked sales from today. */
export const parkedToday = (userId: string) => todaysOnly(readParked(userId)).length;

const parseQty = (q: string) => (/^\d+$/.test(q.trim()) ? Number(q.trim()) : 0);

/** Pieces and total (piasters) of the lines whose product is known (unknown products are dropped on resume). */
export function cartSummary(lines: SaleLine[], known?: (productId: string) => boolean) {
  const kept = known ? lines.filter((l) => known(l.productId)) : lines;
  return {
    pieces: kept.reduce((n, l) => n + parseQty(l.qty), 0),
    total: kept.reduce((n, l) => n + parseQty(l.qty) * (parsePounds(l.price) ?? 0), 0),
  };
}

/** "دلوقتي", "من دقيقة", "من 10 دقايق", "من ساعة", "من ساعتين". */
export function parkedAgo(parkedAt: string, now = new Date()): string {
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(parkedAt).getTime()) / 60_000));
  if (mins < 1) return 'دلوقتي';
  if (mins < 60) return mins === 1 ? 'من دقيقة' : `من ${minutes(mins)}`;
  const h = Math.floor(mins / 60);
  return h === 1 ? 'من ساعة' : `من ${hours(h)}`;
}

/** "من 10 دقايق · 3 قطع · 1,380 ج.م." */
export function parkedLabel(p: ParkedSale, known?: (productId: string) => boolean, now = new Date()): string {
  const s = cartSummary(p.draft.lines, known);
  return `${parkedAgo(p.parkedAt, now)} · ${pieces(s.pieces)} · ${formatMoney(s.total)}`;
}
