// Owner alerts (block 05, decisions 20–21; mockups/alerts.html), shared by the server and the app. Alerts are read
// from the data itself; the owner marks each one as seen (or "شفت الكل"), and seen ones move to the archive.

export const ALERT_KINDS = [
  'below_price', // a sale line below the selling price in force (every one, owner 2026-12-24)
  'negative_stock', // a sale took the stock below 0
  'never_bought', // sold with cost 0: the product was never bought (block 04 decision 14)
  'late_after_close', // an offline sale that arrived after its day was closed (block 04 decision 10)
  'close_difference', // a daily close where the counted cash ≠ expected
  'count_difference', // a confirmed stock count line with a difference
  'damaged_return', // a return line with damaged pieces (their cost is a loss)
  'late_after_count', // a sale made before a product was counted but received after it (decision 14)
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const isAlertKind = (v: unknown): v is AlertKind => typeof v === 'string' && (ALERT_KINDS as readonly string[]).includes(v);

/** Chip labels (mockups/alerts.html; "تحت الحد" became "تحت السعر" when the minimum price was removed). */
export const ALERT_LABELS: Record<AlertKind, string> = {
  below_price: 'تحت السعر',
  negative_stock: 'المخزون بالسالب',
  never_bought: 'اتباع من غير شراء',
  late_after_close: 'وصلت بعد القفل',
  close_difference: 'فرق في الدرج',
  count_difference: 'فرق جرد',
  damaged_return: 'مرتجع تالف',
  late_after_count: 'وصلت بعد الجرد',
};

/** How many alerts one "شفت الكل" may send. */
export const MAX_SEEN_AT_ONCE = 1000;
export const ALERTS_PAGE = 50;

export type Alert = {
  kind: AlertKind;
  sourceId: string; // the sale line / sale / daily close / count line / return line it is about
  at: string; // when it happened (sale time, close time, count confirm time, return time; late sales: when received)
  byName: string | null; // seller, closer, counter, who returned
  productId: string | null;
  productName: string | null;
  saleId: string | null;
  saleNumber: number | null;
  amount: number | null; // piasters: below price → what was given off; never bought → sold for; late after close → the sale;
  // close difference → counted − expected; count difference → difference at cost; damaged return → the loss at cost
  qty: number | null;
  unitPrice?: number; // below price
  listPrice?: number; // below price
  onHandBefore?: number; // negative stock
  onHandNow?: number; // negative stock
  day?: string; // late after close, close difference: the Cairo day
  expected?: number; // close difference
  counted?: number; // close difference
  reason?: string | null; // close / count difference, damaged return
  receivedAt?: string; // late sales
  soldAt?: string; // late after count: the sale time (at = when it was received)
  countId?: string; // count difference, late after count
  countNumber?: number;
  recorded?: number; // count difference
  actual?: number;
  returnId?: string; // damaged return
  returnNumber?: number;
  refund?: number;
  seenAt: string | null;
};

/** GET /api/alerts. */
export type AlertList = {
  alerts: Alert[]; // this page, newest first (archive: latest seen first)
  total: number; // in this tab and kind
  counts: Partial<Record<AlertKind, number>>; // per kind, in this tab
  unseen: number; // all unseen (the "محتاجة مراجعة" tab)
  seen: number; // all seen (the archive tab)
};

/** The owner home's "محتاج انتباهك": unseen alerts, the newest few. */
export type AlertSummary = { unseen: number; top: Alert[] };
