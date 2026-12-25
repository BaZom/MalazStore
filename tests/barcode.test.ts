// Receipts (owner, 2026-12-26): the sale number S-… is printed as a Code 128 (set B) the scanner can read back.
import { describe, expect, it } from 'vitest';
import { CODE128_QUIET, code128Bars, code128Values, code128Widths } from '../src/shared/barcode.ts';

describe('Code 128 set B', () => {
  it('encodes "S-0001" with the right check symbol and patterns', () => {
    // Set B value = ASCII − 32: S=51, -=13, 0=16, 1=17.
    // Check = (104 + 1·51 + 2·13 + 3·16 + 4·16 + 5·16 + 6·17) mod 103 = 475 mod 103 = 63.
    expect(code128Values('S-0001')).toEqual([51, 13, 16, 16, 16, 17, 63]);
    // Start B 211214 · S 213113 · - 122132 · 0 123122 ×3 · 1 123221 · check(63) 111224 · stop 2331112.
    expect(code128Widths('S-0001')).toBe('211214' + '213113' + '122132' + '123122'.repeat(3) + '123221' + '111224' + '2331112');
    // "S-0002": 481 mod 103 = 69.
    expect(code128Values('S-0002').at(-1)).toBe(69);
  });

  it('is 11 modules per symbol, 13 for the stop, plus the quiet zones', () => {
    const widths = code128Widths('S-0001');
    const sum = (w: string) => [...w].reduce((n, d) => n + Number(d), 0);
    // Every symbol (start, 6 characters, check) is 11 modules.
    for (let i = 0; i < 8; i++) expect(sum(widths.slice(i * 6, i * 6 + 6))).toBe(11);
    expect(sum(widths)).toBe(8 * 11 + 13);
    const { bars, width } = code128Bars('S-0001');
    expect(width).toBe(8 * 11 + 13 + 2 * CODE128_QUIET);
    expect(bars[0]).toEqual([CODE128_QUIET, 2]); // the start symbol's first bar
    expect(bars.length).toBe(8 * 3 + 4); // 3 bars per symbol, 4 in the stop
    // A typo in the table shows up as a symbol that isn't 11 modules: every printable character, alone.
    for (let c = 32; c <= 126; c++) {
      const w = code128Widths(String.fromCharCode(c));
      for (let i = 0; i < 3; i++) expect(sum(w.slice(i * 6, i * 6 + 6))).toBe(11);
    }
  });

  it('refuses text it cannot encode', () => {
    expect(() => code128Values('')).toThrow();
    expect(() => code128Values('بيعة')).toThrow();
  });
});
