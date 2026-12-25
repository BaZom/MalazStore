// Block 04b: what this device keeps in localStorage (BUILD_PLAN §1: no Dexie) and a small status store for the
// chip, the banner and the pages. Keys:
//   malaz-catalog          the device copy of the products (never costs) + when it was taken
//   malaz-session          the logged-in user as last checked online (12-hour offline rule)
//   malaz-outbox:<saleId>  one unsent sale (decision 1); not a draft, so logout and clearDrafts leave it alone
//   malaz-logout-pending   a logout made offline: the next online start calls /api/logout first
import { useSyncExternalStore } from 'react';
import type { Me } from '../shared/permissions.ts';
import { deviceProduct, isLate, type DeviceProduct, type OutboxRecord, type SessionSnapshot } from './offline.ts';

const CATALOG = 'malaz-catalog';
const SESSION = 'malaz-session';
const OUTBOX = 'malaz-outbox:';
const LOGOUT_PENDING = 'malaz-logout-pending';
const PERSIST_ASKED = 'malaz-persist-asked';

/** The device's storage is full (or blocked): the sale wasn't kept. */
export class StorageFullError extends Error {
  constructor() {
    super('مساحة التخزين على الجهاز ده مليانة، فالبيعة ماتحفظتش. السلة لسه موجودة. فضّي مساحة أو وصّل النت وجرّب تاني.');
  }
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

/** Throws StorageFullError when the browser refuses (quota, private mode). */
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new StorageFullError();
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was kept
  }
}

// ---------- the device copy of the catalog ----------

export type Catalog = { products: DeviceProduct[]; at: string };

/** Offline with no copy yet (the device never loaded the products online). */
export const NO_COPY = 'مفيش نسخة من المنتجات على الجهاز ده. وصّل النت مرة واحدة عشان تتحمّل، وبعدها البيع والبحث يشتغلوا من غير نت.';

export const readCatalog = () => read<Catalog>(CATALOG);

/** Keeps the list as the device copy, without any cost field. A full storage only means an older copy. */
export function saveCatalog(products: DeviceProduct[]) {
  try {
    write(CATALOG, { products: products.map(deviceProduct), at: new Date().toISOString() } satisfies Catalog);
  } catch {
    // keep the older copy
  }
  changed();
}

/** Stock from the server's answer to a sale (POST /api/sales → products[].onHand). */
export function applyStock(updates: { id: string; onHand: number }[]) {
  const catalog = readCatalog();
  if (!catalog || updates.length === 0) return;
  const next = new Map(updates.map((u) => [u.id, u.onHand]));
  try {
    write(CATALOG, { ...catalog, products: catalog.products.map((p) => (next.has(p.id) ? { ...p, onHand: next.get(p.id)! } : p)) });
  } catch {
    // keep the older copy
  }
  changed();
}

// ---------- session snapshot and logout ----------

export const readSession = () => read<SessionSnapshot>(SESSION);

export function saveSession(me: Me) {
  try {
    write(SESSION, { me, checkedAt: Date.now() } satisfies SessionSnapshot);
  } catch {
    // without a snapshot the app simply can't open offline
  }
}

export const clearSession = () => remove(SESSION);

export const isLogoutPending = () => read<boolean>(LOGOUT_PENDING) === true;

export function setLogoutPending(on: boolean) {
  if (!on) return remove(LOGOUT_PENDING);
  try {
    write(LOGOUT_PENDING, true);
  } catch {
    // nothing more we can do
  }
}

// ---------- unsent sales ----------

/** Every unsent sale on this device, oldest sale time first. */
export function readOutbox(): OutboxRecord[] {
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage).filter((k) => k.startsWith(OUTBOX));
  } catch {
    return [];
  }
  return keys
    .map((k) => read<OutboxRecord>(k))
    .filter((r): r is OutboxRecord => !!r && !!r.body && Array.isArray(r.body.lines))
    .sort((a, b) => Date.parse(a.body.createdAt) - Date.parse(b.body.createdAt));
}

export const readQueued = (id: string) => read<OutboxRecord>(OUTBOX + id);

/** Keeps a new unsent sale. Throws StorageFullError: the caller keeps the cart and says so. */
export function queueSale(record: OutboxRecord) {
  write(OUTBOX + record.id, record);
  changed();
  askPersistOnce();
}

/** Saves a changed record (tries, refused). Ignored when the storage refuses: the old record stays. */
export function updateQueued(record: OutboxRecord) {
  try {
    write(OUTBOX + record.id, record);
  } catch {
    // the old record stays
  }
  changed();
}

export function removeQueued(id: string) {
  remove(OUTBOX + id);
  changed();
}

/** After the first queued sale: ask the browser not to clear this site's storage on its own. */
function askPersistOnce() {
  if (read<boolean>(PERSIST_ASKED)) return;
  try {
    write(PERSIST_ASKED, true);
  } catch {
    return;
  }
  void navigator.storage?.persist?.().catch(() => false);
}

// ---------- status store (chip, banner, pages) ----------

export type Status = {
  online: boolean;
  /** Unsent sales this user sees: their own; the owner sees every sale on the device. */
  pending: number;
  refused: number;
  /** Some unsent sale on this device has waited more than 24 hours. */
  late: boolean;
  updateReady: boolean;
  /** Changes whenever the outbox or the copy changes, so pages re-read them. */
  version: number;
};

let viewer: Pick<Me, 'id' | 'role'> | null = null;
let status: Status = { online: true, pending: 0, refused: 0, late: false, updateReady: false, version: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<Status>) {
  status = { ...status, ...next };
  listeners.forEach((l) => l());
}

/** Records this user sees (own; owner: all). */
export function visibleRecords(records = readOutbox()): OutboxRecord[] {
  if (!viewer) return [];
  return viewer.role === 'owner' ? records : records.filter((r) => r.userId === viewer!.id);
}

function changed() {
  const all = readOutbox();
  const mine = visibleRecords(all);
  const now = Date.now();
  set({ pending: mine.length, refused: mine.filter((r) => r.status === 'refused').length, late: all.some((r) => isLate(r, now)), version: status.version + 1 });
}

/** Who is using the app (for the counts). */
export function setViewer(me: Pick<Me, 'id' | 'role'> | null) {
  viewer = me;
  changed();
}

export function setOnline(online: boolean) {
  if (status.online === online) return;
  set({ online });
  document.body.classList.toggle('offline', !online);
}

let applyUpdate: (() => void) | null = null;

/** A new version of the app is ready (main.tsx); `apply` loads it when the user taps "حدّث" (never by itself). */
export function setUpdateReady(apply: () => void) {
  applyUpdate = apply;
  set({ updateReady: true });
}

export const runUpdate = () => applyUpdate?.();

export const getStatus = () => status;

/** Re-reads the storage (another tab queued or sent a sale; a minute passed for the 24-hour warning). */
export const refreshStatus = changed;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useStatus(): Status {
  return useSyncExternalStore(subscribe, getStatus);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key.startsWith(OUTBOX) || e.key === CATALOG) changed();
  });
}
