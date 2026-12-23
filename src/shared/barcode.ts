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
