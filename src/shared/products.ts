// Product catalog rules shared by the server and the app (BUILD_PLAN.md §2 "Search (block 02)").

/** A product as the API sends it. Cost fields and the supplier are missing for users who may not see costs. */
export type Product = {
  id: string;
  name: string;
  altName: string | null;
  category: string | null;
  defaultPrice: number; // piasters
  minPrice: number; // piasters
  onHand: number; // pieces in the shop (cache of stock_movements); may be below 0 once selling starts
  avgCost?: number;
  lastCost?: number | null;
  lastSupplierId?: string | null;
  lastSupplierName?: string | null;
  barcodes: string[];
};

/** One row of a product's price history (owner only). */
export type PriceChange = {
  id: string;
  kind: 'cost' | 'sell';
  price: number;
  minPrice: number | null;
  supplierId: string | null;
  supplierName: string | null;
  source: 'opening' | 'purchase' | 'manual'; // 'opening': old opening-stock rows (screen removed) and seed selling prices
  reason: string | null;
  createdByName: string;
  createdAt: string; // ISO time
  /** Cost rows from a purchase: which one, its date (YYYY-MM-DD), how many pieces, and whether it was cancelled later. */
  purchase: { id: string; number: number; purchasedOn: string; qty: number; cancelled: boolean } | null;
};

/** Reasons offered in the owner's "change selling price" form (mockups/product-history.html). */
export const PRICE_REASONS = ['سعر الشراء زاد', 'سعر الشراء نزل', 'السوق اتغير', 'عرض لفترة'] as const;
export const OTHER_REASON = 'سبب تاني';

export const NAME_MAX = 120;
export const CATEGORY_MAX = 60;
export const REASON_MAX = 200;
/** Largest amount a Postgres integer column holds. */
export const MAX_PIASTERS = 2_147_483_647;

/**
 * Text as search compares it: case ignored, Arabic letter variants the same (أ إ آ → ا, ة → ه, ى → ي),
 * spaces collapsed. Also used for the "same name" warning when adding a product.
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A barcode as typed or scanned: trimmed, Arabic digits turned into 0-9. */
export function cleanBarcode(input: string): string {
  return input.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Barcodes are visible ASCII without spaces (EAN/UPC digits, Code 128 letters), up to 64 characters. */
export function isValidBarcode(barcode: string): boolean {
  return /^[\x21-\x7E]{1,64}$/.test(barcode);
}

/** Search rule: the typed text is part of the name or second name, or equals one of the barcodes exactly. */
export function matchesSearch(product: Pick<Product, 'name' | 'altName' | 'barcodes'>, query: string): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  if (normalizeText(product.name).includes(q)) return true;
  if (product.altName && normalizeText(product.altName).includes(q)) return true;
  const code = cleanBarcode(query);
  return product.barcodes.includes(code);
}

/** Selling + minimum price rule (owner decision 5). Returns an Arabic message, or null if fine. */
export function pricesProblem(defaultPrice: unknown, minPrice: unknown): string | null {
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n <= MAX_PIASTERS;
  if (!whole(defaultPrice) || defaultPrice <= 0) return 'اكتب سعر البيع (أكبر من صفر).';
  if (!whole(minPrice) || minPrice < 0) return 'اكتب أقل سعر للبيع (صفر أو أكتر).';
  if (minPrice > defaultPrice) return 'أقل سعر لازم يكون أقل من سعر البيع أو قده.';
  return null;
}

/** A few letters for the product's little square, as in the mockups: "Oral-B iO9" → "iO9", "Braun Thermoscan 7" → "B7", "Ugreen Tracker" → "UG". */
export function thumbText(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? '';
  const last = words[words.length - 1] ?? '';
  if (words.length > 1 && /\d/.test(last) && last.length <= 4) return last.length === 1 ? `${first[0]}${last}` : last;
  return first.slice(0, 2).toUpperCase();
}
