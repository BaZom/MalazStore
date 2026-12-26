// Shapes and rules of the sales and daily-close API (block 04), shared by the server and the app.
// Fields marked "costs" are missing for users who may not see costs (COST_FIELDS in src/server/costs.ts).

/** Largest number of lines in one sale. */
export const MAX_SALE_LINES = 200;

/** Decision 9: a device clock more than this far ahead of the server → the server's time is used. */
export const FUTURE_SLACK_MS = 10 * 60 * 1000;

/** Decision 17: before this hour (Cairo), the daily close defaults to yesterday if yesterday isn't closed. */
export const CLOSE_DAY_STARTS_AT = 6;

export const CLOSE_REASON_MAX = 300;

/** The hour (0–23) in Cairo. */
export function cairoHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(now));
}

/** "2026-12-05" ± n days. */
export function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Cash received minus the total (negative = short). */
export const changeDue = (cashReceived: number, total: number) => cashReceived - total;

export type SaleLineView = {
  id: string;
  productId: string;
  productName: string;
  altName: string | null;
  category: string | null;
  qty: number;
  unitPrice: number; // the agreed price
  listPrice: number; // the selling price in force at the sale time (set by the server)
  onHand: number; // the product's stock now
  belowListPrice: boolean; // sold below that price (flag, never a block)
  stockWentNegative: boolean;
  unitCost?: number; // costs
};

export type SaleView = {
  id: string;
  number: number;
  total: number;
  cashReceived: number;
  createdAt: string; // sale time (ISO)
  receivedAt: string;
  createdByName: string;
  lines: SaleLineView[];
  costTotal?: number; // costs: Σ qty × unit cost (cost of goods)
};

/** POST /api/sales answer: the sale and the stock of its products now (block 04b updates the device copy with it). */
export type SaleSaved = { sale: SaleView; products: { id: string; onHand: number }[]; repeated: boolean };

/** One day's drawer numbers (the same function feeds the close, its preview and the owner home). */
export type DrawerNumbers = {
  day: string; // YYYY-MM-DD, Cairo
  openingFloat: number | null; // null: no close yet, the first close asks for it (decision 1)
  cashSales: number;
  saleCount: number;
  cashRefunds: number; // refunds paid from the drawer that day (block 05)
  cashOut: number; // paid from the drawer that day: purchases (what was paid then, cancelled ones too) + supplier payments
  expected: number | null; // opening float + sales − refunds − out; null while the opening float is unknown
};

export type DailyCloseView = {
  id: string;
  day: string;
  openingFloat: number;
  cashSales: number;
  cashRefunds: number;
  cashOut: number;
  expected: number;
  counted: number;
  difference: number; // counted − expected (+ more, − short)
  reason: string | null;
  floatLeft: number;
  handOver: number; // counted − float left
  closedByName: string;
  closedAt: string;
};

/** GET /api/daily-close. */
export type DailyClosePreview = {
  day: string;
  today: string;
  latestClosedDay: string | null;
  numbers: DrawerNumbers;
  close: DailyCloseView | null; // this day's saved close
  /** Why this day can't be closed (already closed is shown through `close`). */
  blocked: string | null;
};

/** Owner home: today's sales and the drawer. */
export type TodaySales = { count: number; total: number };
export type HomeDrawer = DrawerNumbers & { closed: DailyCloseView | null };
