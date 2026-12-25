// Shop barcodes (owner adjustments 2026-12-23): every product gets one EAN-13 made by the app, in the
// in-store range (numbers starting with 2 are never given to factory products): "20" + a 10-digit number
// (the next of the database sequence shop_barcode_seq) + the check digit. Shared by the server (making the
// code) and the app (drawing the sticker's bars).

/** The EAN-13 check digit of the first 12 digits: weights 1, 3, 1, 3, … from the left. */
export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) throw new Error(`EAN-13 needs 12 digits, got "${first12}"`);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

/** 13 digits with a correct check digit. */
export function isEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** The shop's code for the n-th product: 1 → "2000000000015". */
export function shopBarcode(n: number): string {
  if (!Number.isSafeInteger(n) || n < 1 || n > 9_999_999_999) throw new Error(`Shop barcode number out of range: ${n}`);
  const first12 = `20${String(n).padStart(10, '0')}`;
  return `${first12}${ean13CheckDigit(first12)}`;
}

// Bar patterns of each digit (1 = bar, 0 = space), 7 modules each.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
/** Which of the left six digits use the G set, chosen by the first digit (it has no bars of its own). */
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** The 95 modules of an EAN-13 (guards included) as "1"/"0". */
export function ean13Modules(code: string): string {
  if (!isEan13(code)) throw new Error(`Not a valid EAN-13: "${code}"`);
  const d = [...code].map(Number);
  const parity = PARITY[d[0]!]!;
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === 'L' ? L : G)[d[i]!];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[d[i]!];
  return bits + '101';
}

// Code 128 (receipts, owner 2026-12-26): the sale number S-… on the receipt, so a return can find the sale by
// scanning it. Code Set B only (printable ASCII 32–126: digits, letters, hyphen). Each symbol is 6 alternating
// bar/space widths that add up to 11 modules; the stop symbol has 7 widths (13 modules).

/** Bar/space widths of symbol values 0–105, starting with a bar (ISO/IEC 15417 table). */
const CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
];
const START_B = 104;
const STOP = '2331112';
/** Empty modules on each side so a scanner finds the edges. */
export const CODE128_QUIET = 10;

/** Code Set B values of the text, then the check value: (104 + Σ position × value) mod 103. */
export function code128Values(text: string): number[] {
  if (!/^[\x20-\x7e]{1,40}$/.test(text)) throw new Error(`Code 128 B needs 1–40 printable ASCII characters, got "${text}"`);
  const values = [...text].map((c) => c.charCodeAt(0) - 32);
  const check = values.reduce((sum, v, i) => sum + (i + 1) * v, START_B) % 103;
  return [...values, check];
}

/** The widths of the whole symbol, quiet zones excluded: start B, the text, the check symbol, the stop (bars first). */
export function code128Widths(text: string): string {
  return CODE128[START_B]! + code128Values(text).map((v) => CODE128[v]!).join('') + STOP;
}

/** Bars as [x, width] in modules, the left quiet zone included (x of the first bar = CODE128_QUIET). */
export function code128Bars(text: string): { bars: [number, number][]; width: number } {
  const widths = code128Widths(text);
  const bars: [number, number][] = [];
  let x = CODE128_QUIET;
  for (let i = 0; i < widths.length; i++) {
    const w = Number(widths[i]);
    if (i % 2 === 0) bars.push([x, w]);
    x += w;
  }
  return { bars, width: x + CODE128_QUIET };
}
