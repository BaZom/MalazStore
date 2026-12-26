// Shapes and rules of the stock count API (block 05, decisions 13–18), shared by the server and the app.
// Fields marked "costs" are missing for users who may not see costs (COST_FIELDS in src/server/costs.ts).

/** mockups/stock-count.html: the reasons for a difference, + "سبب تاني" with typed text. */
export const COUNT_REASONS = ['قطعة مفقودة', 'تالفة', 'غلطة في التسجيل'] as const;
export const COUNT_OTHER_REASON = 'سبب تاني';
export const COUNT_REASON_MAX = 200;

export type CountStatus = 'draft' | 'confirmed' | 'cancelled';

/** 1 → "C-0001" (numbers may skip: a cancelled count keeps its number). */
export const countNumber = (n: number) => `C-${String(n).padStart(4, '0')}`;

/** Decision 14: a sale made before this line was counted that reached the server after it (an offline sale). */
export type LateSale = { saleId: string; saleNumber: number; qty: number; soldAt: string; receivedAt: string };

export type CountLineView = {
  id: string;
  productId: string;
  productName: string;
  category: string | null;
  recordedQty: number; // the system number when it was counted (decision 13: the difference is fixed then)
  actualQty: number;
  difference: number; // actual − recorded: the adjustment the confirm writes
  reason: string | null;
  enteredByName: string;
  enteredAt: string;
  onHand: number; // the product's stock now
  lateSales: LateSale[];
  unitCost?: number; // costs: the average cost now (open count) or the adjustment's cost (confirmed)
  costValue?: number; // costs: difference × unitCost (negative = missing)
};

export type CountView = {
  id: string;
  number: number;
  status: CountStatus;
  version: number; // send it back with the confirm: the owner confirms what was reviewed
  createdByName: string;
  createdAt: string;
  confirmedByName: string | null;
  confirmedAt: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  lines: CountLineView[];
  costValue?: number; // costs: Σ lines' costValue
};

/** POST /api/stock-counts/:id/confirm and /cancel answers. */
export type CountSaved = { count: CountView; repeated: boolean };
