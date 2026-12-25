// Block 04b: the rules of offline selling, as pure functions (no browser needed, tested in tests/offline.test.ts).
// Storage lives in device.ts, the sending loop in sync.ts. Decisions: block 04 items 8–12 and 22–24, block 04b 1–7.
import type { Me } from '../shared/permissions.ts';

/** Decision 22: offline, the app only continues a session the server checked within the last 12 hours. */
export const OFFLINE_LOGIN_MS = 12 * 60 * 60 * 1000;
/** Decision 11: unsent sales never expire, but after 24 hours the device warns in red. */
export const LATE_MS = 24 * 60 * 60 * 1000;
/** A device clock that went back more than this since the last check doesn't count as a usable session. */
const CLOCK_BACK_SLACK_MS = 5 * 60 * 1000;

/** A product as the device keeps it: never any cost field (block 04b "I'll assume"). */
export type DeviceProduct = {
  id: string;
  name: string;
  altName: string | null;
  category: string | null;
  defaultPrice: number;
  onHand: number;
  barcode: string | null;
};

/** The logged-in user as last checked online (`checkedAt`: ms since 1970, device clock). */
export type SessionSnapshot = { me: Me; checkedAt: number };

export type OutboxLine = { id: string; productId: string; qty: number; unitPrice: number };
/** Exactly what POST /api/sales gets (soldBy is added when the owner sends another user's sale). */
export type OutboxBody = { id: string; createdAt: string; cashReceived: number; lines: OutboxLine[] };

/** A sale kept on the device until the server has it (one localStorage key per sale). */
export type OutboxRecord = {
  id: string;
  userId: string;
  userName: string;
  body: OutboxBody;
  /** What the seller saw, to show the sale before it is sent: names and the selling price at that moment. */
  show: Record<string, { name: string; category: string | null; price: number }>;
  status: 'waiting' | 'refused';
  error?: string;
  tries: number;
  lastTryAt: string | null;
};

/** Whether the app may open offline with this snapshot (decision 22, block 04b decision 7). */
export function sessionUsable(snapshot: SessionSnapshot | null, now: number): boolean {
  if (!snapshot) return false;
  const age = now - snapshot.checkedAt;
  return age > -CLOCK_BACK_SLACK_MS && age < OFFLINE_LOGIN_MS;
}

export type Next = 'done' | 'retry' | 'refused' | 'stop';

/**
 * What to do with a queued sale after the server's answer (HTTP status; 0 = no answer, 'timeout').
 * done: saved (201) or saved before (200). stop: the server can't be reached (0, 502–504, timeout) or the session
 * ended (401: the queue stays, the user logs in again). refused: the server won't take it (400, 403, 404, 409 and
 * other 4xx): it stays on the device in red with the server's message (decision 2), the others go on. retry: a
 * passing problem (429, 500 and other 5xx): it stays waiting for the next run.
 */
export function whatNext(status: number | 'timeout'): Next {
  if (status === 'timeout' || status === 0 || status === 502 || status === 503 || status === 504 || status === 401) return 'stop';
  if (status === 200 || status === 201) return 'done';
  if (status === 429 || status >= 500) return 'retry';
  if (status >= 400) return 'refused';
  return 'retry';
}

/** One sale to send now; `soldBy` when the owner sends it for its seller. */
export type ToSend = { record: OutboxRecord; soldBy?: string };

/**
 * Which queued sales this user sends now, oldest sale time first (decisions 23–24): their own; the owner also
 * sends those of deactivated users, under the seller's name. Refused ones only when retried by hand (`retry`
 * ids): then also, for the owner, another user's (block 04b decision 2).
 */
export function toSend(records: OutboxRecord[], me: Pick<Me, 'id' | 'role'>, inactiveIds: ReadonlySet<string>, retry: ReadonlySet<string> = new Set()): ToSend[] {
  const owner = me.role === 'owner';
  return records
    .filter((r) => {
      const mine = r.userId === me.id;
      if (r.status === 'refused') return retry.has(r.id) && (mine || owner);
      return mine || (owner && inactiveIds.has(r.userId));
    })
    .sort((a, b) => Date.parse(a.body.createdAt) - Date.parse(b.body.createdAt))
    .map((record) => (record.userId === me.id ? { record } : { record, soldBy: record.userId }));
}

/** Stock as the device shows it: the copy minus the pieces in this device's unsent sales (waiting or refused). */
export function stockWithPending<P extends { id: string; onHand: number }>(catalog: P[], records: OutboxRecord[]): P[] {
  const sold = new Map<string, number>();
  for (const r of records) for (const l of r.body.lines) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.qty);
  if (sold.size === 0) return catalog;
  return catalog.map((p) => (sold.has(p.id) ? { ...p, onHand: p.onHand - sold.get(p.id)! } : p));
}

/** The sale's total from its lines. */
export const recordTotal = (r: OutboxRecord) => r.body.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);

/** Whether an unsent sale has waited more than 24 hours (decision 11). */
export const isLate = (r: OutboxRecord, now: number) => now - Date.parse(r.body.createdAt) > LATE_MS;

/** Only the fields the device may keep (no costs). */
export function deviceProduct(p: DeviceProduct): DeviceProduct {
  return { id: p.id, name: p.name, altName: p.altName, category: p.category, defaultPrice: p.defaultPrice, onHand: p.onHand, barcode: p.barcode };
}
