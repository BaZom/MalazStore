// Block 04b: the offline rules (src/client/offline.ts), no browser needed. December story: أحمد sells iO9 offline
// on the shop phone; the owner later sends the sales of a deactivated employee under their name.
import { describe, expect, it } from 'vitest';
import { LATE_MS, OFFLINE_LOGIN_MS, isLate, sessionUsable, stockWithPending, toSend, whatNext, type OutboxRecord, type SessionSnapshot } from '../src/client/offline.ts';
import type { Me } from '../src/shared/permissions.ts';

const NOW = Date.parse('2026-12-05T14:40:00+02:00');
const HOUR = 60 * 60 * 1000;
const perms = { sell: true, dailyClose: true, purchase: false, addProducts: false, return: false, stockCount: false, viewCosts: false };
const owner: Me = { id: 'owner', username: 'owner', displayName: 'المالك', role: 'owner', permissions: { ...perms, purchase: true, addProducts: true, return: true, stockCount: true, viewCosts: true } };
const ahmed: Me = { id: 'ahmed', username: 'ahmed', displayName: 'أحمد محمد', role: 'employee', permissions: perms };

function record(id: string, userId: string, at: string, lines: [productId: string, qty: number][], status: OutboxRecord['status'] = 'waiting'): OutboxRecord {
  return {
    id,
    userId,
    userName: userId,
    body: { id, createdAt: at, cashReceived: 0, lines: lines.map(([productId, qty], i) => ({ id: `${id}-${i}`, productId, qty, unitPrice: 110_000 })) },
    show: {},
    status,
    tries: 0,
    lastTryAt: null,
  };
}

describe('offline rules', () => {
  it('12-hour rule: a session checked online less than 12 hours ago opens offline; older, none, or a clock set far back does not', () => {
    const snap = (age: number): SessionSnapshot => ({ me: ahmed, checkedAt: NOW - age });
    expect(sessionUsable(snap(0), NOW)).toBe(true);
    expect(sessionUsable(snap(11 * HOUR + 59 * 60_000), NOW)).toBe(true);
    expect(sessionUsable(snap(OFFLINE_LOGIN_MS), NOW)).toBe(false);
    expect(sessionUsable(snap(13 * HOUR), NOW)).toBe(false);
    expect(sessionUsable(null, NOW)).toBe(false);
    expect(sessionUsable(snap(-2 * 60_000), NOW)).toBe(true); // a clock a little behind the last check
    expect(sessionUsable(snap(-HOUR), NOW)).toBe(false); // the clock was set back an hour
  });

  it('answer → action: saved or saved before → done; no answer → stop; session ended → stop (queue kept); refused → refused; passing problems → retry', () => {
    expect(whatNext(201)).toBe('done');
    expect(whatNext(200)).toBe('done');
    for (const s of [0, 502, 503, 504, 'timeout', 401] as const) expect(whatNext(s)).toBe('stop');
    for (const s of [400, 403, 404, 409]) expect(whatNext(s)).toBe('refused');
    for (const s of [429, 500]) expect(whatNext(s)).toBe('retry');
  });

  it('which sales go: own ones oldest first; the owner also sends a deactivated user’s (with soldBy) but not an active one’s; refused ones only when retried', () => {
    const records = [
      record('a2', 'ahmed', '2026-12-05T13:00:00+02:00', [['io9', 1]]),
      record('a1', 'ahmed', '2026-12-05T11:00:00+02:00', [['io9', 2]]),
      record('m1', 'mohamed', '2026-12-05T10:00:00+02:00', [['ugreen', 1]]),
      record('o1', 'owner', '2026-12-05T12:00:00+02:00', [['braun', 1]]),
      record('a0', 'ahmed', '2026-12-05T09:00:00+02:00', [['io9', 1]], 'refused'),
    ];

    // أحمد: his own waiting ones, oldest sale time first; never others'.
    expect(toSend(records, ahmed, new Set()).map((t) => [t.record.id, t.soldBy])).toEqual([['a1', undefined], ['a2', undefined]]);
    // His refused one only when he taps "جرّب تاني".
    expect(toSend(records, ahmed, new Set(), new Set(['a0'])).map((t) => t.record.id)).toEqual(['a0', 'a1', 'a2']);

    // Owner, nobody deactivated: only the owner's own (decision 23: each user's sales are sent by that user).
    expect(toSend(records, owner, new Set()).map((t) => t.record.id)).toEqual(['o1']);
    // Owner, أحمد deactivated (decision 24): his waiting sales too, under his name, all oldest first.
    expect(toSend(records, owner, new Set(['ahmed'])).map((t) => [t.record.id, t.soldBy])).toEqual([
      ['a1', 'ahmed'],
      ['o1', undefined],
      ['a2', 'ahmed'],
    ]);
    // Owner sends a refused sale of an active employee under the seller's name (block 04b decision 2).
    expect(toSend(records, owner, new Set(), new Set(['a0'])).map((t) => [t.record.id, t.soldBy])).toEqual([
      ['a0', 'ahmed'],
      ['o1', undefined],
    ]);
  });

  it('stock shown offline = the device copy minus this device’s unsent sales (waiting and refused)', () => {
    const catalog = [
      { id: 'io9', name: 'Oral-B iO9', onHand: 5 },
      { id: 'ugreen', name: 'Ugreen Tracker', onHand: 45 },
      { id: 'braun', name: 'Braun Thermoscan 7', onHand: 0 },
    ];
    const records = [
      record('s1', 'ahmed', '2026-12-05T14:41:00+02:00', [['io9', 2]]),
      record('s2', 'mohamed', '2026-12-05T14:50:00+02:00', [['io9', 1], ['braun', 1]], 'refused'),
    ];
    expect(stockWithPending(catalog, records).map((p) => [p.id, p.onHand])).toEqual([
      ['io9', 2],
      ['ugreen', 45],
      ['braun', -1],
    ]);
    expect(stockWithPending(catalog, [])).toBe(catalog);
    expect(catalog[0]!.onHand).toBe(5); // the copy itself is not changed
  });

  it('24-hour warning: an unsent sale older than a day is late', () => {
    const r = record('s1', 'ahmed', new Date(NOW - LATE_MS - 60_000).toISOString(), [['io9', 1]]);
    expect(isLate(r, NOW)).toBe(true);
    expect(isLate(record('s2', 'ahmed', new Date(NOW - 23 * HOUR).toISOString(), [['io9', 1]]), NOW)).toBe(false);
  });
});
