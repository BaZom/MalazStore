// The operations log (block 05 decision 19; mockups/history.html), shared by the server and the app: sales,
// purchases (cancelled ones marked), returns and confirmed stock counts, newest first. Employees see their own.
// Fields marked "costs" are missing for users who may not see costs.

export const HISTORY_KINDS = ['sale', 'purchase', 'return', 'count'] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];
export const isHistoryKind = (v: unknown): v is HistoryKind => typeof v === 'string' && (HISTORY_KINDS as readonly string[]).includes(v);

export const HISTORY_LABELS: Record<HistoryKind, string> = { sale: 'بيع', purchase: 'شراء', return: 'مرتجع', count: 'جرد' };
export const HISTORY_PAGE = 30;

/** One product in an operation: pieces sold / bought / returned, or a count's difference (signed) and its reason. */
export type HistoryLine = { name: string; qty: number; damaged?: boolean; reason?: string | null };

export type HistoryRow = {
  kind: HistoryKind;
  id: string;
  number: number;
  at: string; // sale time, purchase day (end of it for a past-dated purchase), return time, count confirm time
  byName: string; // seller, buyer, who returned, who confirmed the count
  lines: HistoryLine[]; // counts: only the products with a difference
  pieces: number; // the stock change: −sold, +bought, +resellable returned, ± count differences
  total: number | null; // sale total, purchase total, refund; null for counts
  cancelled: boolean; // a cancelled purchase
  flagged: boolean; // a sale with a line below the price or past stock
  supplierId: string | null; // purchases
  supplierName: string | null;
  saleId: string | null; // returns: the original sale
  saleNumber: number | null;
  costValue?: number; // costs: counts only, Σ difference × cost (negative = missing)
};

/** GET /api/history. */
export type HistoryList = {
  rows: HistoryRow[];
  total: number; // rows matching (this kind)
  counts: Record<HistoryKind | 'all', number>; // per kind, with the other filters
  months: string[]; // YYYY-MM that have operations, newest first
  people: { id: string; name: string }[]; // owner only (empty for employees)
  suppliers: { id: string; name: string }[]; // owner only
};

/** "S-0001", "p3", "C 1", "12" → the kind (if given) and number; null when the text isn't an operation number. */
export function parseOperationNumber(text: string): { kind: HistoryKind | null; number: number } | null {
  const t = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const m = /^(?:([spcr])\s*-?\s*)?(\d{1,9})$/i.exec(t);
  if (!m) return null;
  const n = Number(m[2]);
  if (n <= 0) return null;
  const letter = m[1]?.toLowerCase();
  const kind = letter === 's' ? 'sale' : letter === 'p' ? 'purchase' : letter === 'r' ? 'return' : letter === 'c' ? 'count' : null;
  return { kind, number: n };
}
