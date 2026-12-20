import { describe, expect, it } from 'vitest';
import { formatMoney, parsePounds } from '../src/shared/money.ts';
import { pieces, stockLabel } from '../src/shared/plural.ts';

describe('money (integer piasters)', () => {
  it('formats piasters as pounds', () => {
    expect(formatMoney(125_000)).toBe('1,250 ج.م.');
    expect(formatMoney(1_018_000)).toBe('10,180 ج.م.');
    expect(formatMoney(125_050)).toBe('1,250.50 ج.م.');
    expect(formatMoney(0)).toBe('0 ج.م.');
  });

  it('refuses non-whole piasters', () => {
    expect(() => formatMoney(10.5)).toThrow();
  });

  it('parses what people type into piasters', () => {
    expect(parsePounds('1250')).toBe(125_000);
    expect(parsePounds('1,250')).toBe(125_000);
    expect(parsePounds(' 1250.5 ')).toBe(125_050);
    expect(parsePounds('١٢٥٠')).toBe(125_000);
    expect(parsePounds('0.1')).toBe(10);
  });

  it('rejects invalid amounts', () => {
    for (const bad of ['', '-5', '12.345', 'abc', '1.2.3']) expect(parsePounds(bad)).toBeNull();
  });
});

describe('Arabic piece plurals', () => {
  it('uses the right form for each count', () => {
    expect(pieces(1)).toBe('قطعة واحدة');
    expect(pieces(2)).toBe('قطعتين');
    expect(pieces(3)).toBe('3 قطع');
    expect(pieces(10)).toBe('10 قطع');
    expect(pieces(11)).toBe('11 قطعة');
    expect(pieces(35)).toBe('35 قطعة'); // the design file said "35 قطع"
    expect(pieces(100)).toBe('100 قطعة');
    expect(pieces(103)).toBe('103 قطع');
    expect(stockLabel(0)).toBe('خلصان');
    expect(stockLabel(50)).toBe('50 قطعة');
  });
});
