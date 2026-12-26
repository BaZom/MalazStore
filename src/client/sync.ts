// Block 04b: sends the unsent sales and keeps the device copy fresh (BUILD_PLAN §2 "Offline and sync").
// Runs after /api/me answers (app start, the 60-second check, the net coming back, coming back to the app), right
// after a sale is queued, and every 30 seconds while something is waiting. One run at a time (navigator.locks
// across tabs + a flag in this tab); one sale at a time, oldest first; the server saves each sale id once, so a
// sale sent twice (a timeout after the server saved it, two tabs) is still saved once.
import type { Employee, Me } from '../shared/permissions.ts';
import { parkedSales, salesCount } from '../shared/plural.ts';
import type { SaleSaved } from '../shared/sales.ts';
import type { Product } from '../shared/products.ts';
import { api, ApiError, isOffline } from './api.ts';
import {
  applyStock,
  clearSession,
  getStatus,
  isLogoutPending,
  readOutbox,
  readQueued,
  refreshStatus,
  removeQueued,
  saveCatalog,
  saveSession,
  setLogoutPending,
  setOnline,
  setViewer,
  updateQueued,
} from './device.ts';
import { clearDrafts } from './draft.ts';
import { parkedToday } from './parked.ts';
import { toSend, whatNext, type OutboxRecord } from './offline.ts';

const TIMEOUT_MS = 10_000; // a sale or a check that takes longer counts as offline
const SEND_EVERY_MS = 30_000;
const CHECK_EVERY_MS = 60_000;

let current: Me | null = null;
let onMe: ((me: Me) => void) | null = null;
let running: Promise<void> | null = null;
let again = false;
const retryIds = new Set<string>();

/** Starts the triggers for this user. Returns a function that stops them. */
export function startSync(me: Me, onMeChanged: (me: Me) => void): () => void {
  current = me;
  onMe = onMeChanged;
  setViewer(me);
  const onOnline = () => void checkMe();
  const onOffline = () => setOnline(false);
  const onVisible = () => document.visibilityState === 'visible' && void checkMe();
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  const sendTimer = window.setInterval(() => {
    refreshStatus(); // the 24-hour warning and other tabs' changes
    if (current && toSend(readOutbox(), current, new Set()).length + othersWaiting() > 0) void syncNow();
  }, SEND_EVERY_MS);
  const checkTimer = window.setInterval(() => void checkMe(), CHECK_EVERY_MS);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(sendTimer);
    window.clearInterval(checkTimer);
  };
}

/** Owner: other users' waiting sales (sent if their account is deactivated). */
function othersWaiting() {
  if (current?.role !== 'owner') return 0;
  return readOutbox().filter((r) => r.userId !== current!.id && r.status === 'waiting').length;
}

/**
 * GET /api/me: refreshes the user (permissions), the snapshot's time and the online state, then sends.
 * A session that ended (401) goes back to the login page; the unsent sales stay on the device.
 */
export async function checkMe(): Promise<'ok' | 'offline' | 'error'> {
  try {
    const { user } = await api<{ user: Me }>('/api/me', { timeoutMs: TIMEOUT_MS });
    if (current && user.id !== current.id) {
      window.location.reload(); // another user's session on this browser now
      return 'ok';
    }
    saveSession(user);
    if (JSON.stringify(user) !== JSON.stringify(current)) {
      current = user;
      setViewer(user);
      onMe?.(user);
    }
    void syncNow();
    return 'ok';
  } catch (err) {
    if (isOffline(err)) return 'offline';
    if (err instanceof ApiError && err.status === 401) {
      clearSession();
      window.location.href = '/';
    }
    return 'error';
  }
}

/** Sends what this user may send now (`retry`: refused sales the user asked to try again). Resolves when done. */
export function syncNow(retry: string[] = []): Promise<void> {
  retry.forEach((id) => retryIds.add(id));
  if (!current) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await oneAtATime(run);
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Across tabs: if another tab is sending, this one skips (it sees the result through the storage event). */
async function oneAtATime(fn: () => Promise<void>) {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks) return fn();
  await locks.request('malaz-sync', { ifAvailable: true }, async (lock) => {
    if (lock) await fn();
  });
}

async function run() {
  const me = current;
  if (!me) return;
  const retry = new Set(retryIds);
  retryIds.clear();
  const records = readOutbox();

  // Owner (decision 24): sales of deactivated users are sent under their name.
  let inactive = new Set<string>();
  if (me.role === 'owner' && records.some((r) => r.userId !== me.id && r.status === 'waiting')) {
    try {
      const { employees } = await api<{ employees: Employee[] }>('/api/employees', { timeoutMs: TIMEOUT_MS });
      inactive = new Set(employees.filter((e) => !e.active).map((e) => e.id));
    } catch (err) {
      if (isOffline(err)) return;
    }
  }

  for (const { record, soldBy } of toSend(records, me, inactive, retry)) {
    const fresh = readQueued(record.id);
    if (!fresh) continue; // another tab sent it meanwhile
    const result = await send(fresh, soldBy);
    if (result === 'stop') return;
  }

  // Refresh the device copy (new products, prices, stock sold on other devices).
  try {
    const { products } = await api<{ products: Product[] }>('/api/products', { timeoutMs: TIMEOUT_MS });
    saveCatalog(products);
  } catch {
    // keep the copy as it is
  }
}

async function send(record: OutboxRecord, soldBy?: string): Promise<'go-on' | 'stop'> {
  let status: number | 'timeout';
  let message = '';
  let answer: SaleSaved | null = null;
  try {
    answer = await api<SaleSaved>('/api/sales', { method: 'POST', body: soldBy ? { ...record.body, soldBy } : record.body, timeoutMs: TIMEOUT_MS });
    status = 200;
  } catch (err) {
    if (!(err instanceof ApiError)) status = 0;
    else if (err.code === 'timeout') status = 'timeout';
    else if (err.code === 'offline') status = 0;
    else status = err.status;
    message = err instanceof ApiError ? err.message : '';
  }
  const tried = { ...record, tries: record.tries + 1, lastTryAt: new Date().toISOString() };
  switch (whatNext(status)) {
    case 'done':
      applyStock(answer!.products);
      removeQueued(record.id);
      return 'go-on';
    case 'refused':
      updateQueued({ ...tried, status: 'refused', error: message });
      return 'go-on';
    case 'retry':
      updateQueued(tried);
      return 'go-on';
    case 'stop':
      updateQueued(tried);
      return 'stop';
  }
}

/** App start: a logout made offline is finished first (the session cookie still works until then). */
export async function finishPendingLogout(): Promise<boolean> {
  if (!isLogoutPending()) return true;
  try {
    await api('/api/logout', { method: 'POST', timeoutMs: TIMEOUT_MS });
    setLogoutPending(false);
    return true;
  } catch {
    return false;
  }
}

/**
 * Logout (decision 12): online, this user's unsent sales are sent first; any left stay on the device for their
 * next login (after a confirm). Forgets this user's forms and the session snapshot. If the server can't be told,
 * the next online start tells it. Parked sales (device only) are deleted with the forms, after a confirm (owner
 * 2026-12-26). Only the two logout buttons call this.
 */
export async function logout(me: Me) {
  const parked = parkedToday(me.id);
  if (parked > 0 && !window.confirm(`عندك ${parkedSales(parked)}، ${parked === 1 ? 'هتتمسح' : 'هيتمسحوا'} لو خرجت. تخرج؟`)) return;
  if (getStatus().online) await syncNow();
  const left = readOutbox().filter((r) => r.userId === me.id).length;
  if (left > 0 && !window.confirm(`عندك ${salesCount(left)} لسه متبعتتش. هتفضل على الجهاز وتتبعت لما تدخل تاني. تخرج؟`)) return;
  clearDrafts(me.id);
  clearSession();
  try {
    await api('/api/logout', { method: 'POST', timeoutMs: TIMEOUT_MS });
    setLogoutPending(false);
  } catch {
    setLogoutPending(true);
  }
  window.location.href = '/';
}
