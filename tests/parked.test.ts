// Parked sales (owner 2026-12-26, src/client/parked.ts): the label and which ones are deleted as old. No browser.
// December story: أحمد parks a customer's cart (iO9 earbuds at an agreed 1,150 + 2 cables) to serve the next one.
import { describe, expect, it } from 'vitest';
import { cartSummary, parkedAgo, parkedLabel, todaysOnly, type ParkedSale } from '../src/client/parked.ts';
import { hours, parkedSales } from '../src/shared/plural.ts';

const NOW = new Date('2026-12-05T14:40:00+02:00');

function entry(parkedAt: string, name = ''): ParkedSale {
  return {
    name,
    parkedAt,
    draft: {
      id: `sale-${parkedAt}`,
      cash: '',
      cashTouched: false,
      newProduct: false,
      lines: [
        { id: 'l1', productId: 'io9', qty: '1', price: '1150' },
        { id: 'l2', productId: 'cable', qty: '2', price: '115' },
      ],
    },
  };
}

describe('parked sales', () => {
  it('labels a parked cart with how long ago, the pieces and the typed prices', () => {
    expect(parkedLabel(entry('2026-12-05T14:30:00+02:00'), undefined, NOW)).toBe('من 10 دقايق · 3 قطع · 1,380 ج.م.');
    // a product deleted meanwhile is dropped from the label as it is from the cart
    expect(cartSummary(entry('2026-12-05T14:30:00+02:00').draft.lines, (id) => id !== 'cable')).toEqual({ pieces: 1, total: 115_000 });
  });

  it('says how long ago in warm Arabic', () => {
    expect(parkedAgo('2026-12-05T14:39:40+02:00', NOW)).toBe('دلوقتي');
    expect(parkedAgo('2026-12-05T14:39:00+02:00', NOW)).toBe('من دقيقة');
    expect(parkedAgo('2026-12-05T14:38:00+02:00', NOW)).toBe('من دقيقتين');
    expect(parkedAgo('2026-12-05T13:30:00+02:00', NOW)).toBe('من ساعة');
    expect(parkedAgo('2026-12-05T09:00:00+02:00', NOW)).toBe('من 5 ساعات');
  });

  it('keeps only the ones parked today (Cairo day)', () => {
    const today = entry('2026-12-04T22:30:00Z'); // 00:30 on 5 December in Cairo
    const yesterday = entry('2026-12-04T21:30:00Z'); // 23:30 on 4 December in Cairo
    const broken = entry('not a date');
    expect(todaysOnly([today, yesterday, broken], NOW)).toEqual([today]);
  });

  it('counts parked sales and hours with correct plurals', () => {
    expect([1, 2, 3, 11].map(parkedSales)).toEqual(['بيعة واحدة مركونة', 'بيعتين مركونين', '3 بيعات مركونة', '11 بيعة مركونة']);
    expect([1, 2, 3, 11].map(hours)).toEqual(['ساعة واحدة', 'ساعتين', '3 ساعات', '11 ساعة']);
  });
});
