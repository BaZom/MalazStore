// Arabic plurals for piece counts, using the language's own rules (Intl.PluralRules).
// قطعة واحدة، قطعتين، 3 قطع، 11 قطعة، 100 قطعة، 103 قطع

const rules = new Intl.PluralRules('ar');

/** Counts of 0 or more. */
export function pieces(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'قطعة واحدة';
    case 'two':
      return 'قطعتين';
    case 'few':
      return `${n} قطع`;
    default: // zero, many, other
      return `${n} قطعة`;
  }
}

/** Stock on hand as shown on product cards: 0 → "خلصان". */
export function stockLabel(onHand: number): string {
  return onHand === 0 ? 'خلصان' : pieces(onHand);
}

/** Minutes, e.g. for "wait 5 minutes": دقيقة واحدة، دقيقتين، 3 دقايق، 11 دقيقة. */
export function minutes(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'دقيقة واحدة';
    case 'two':
      return 'دقيقتين';
    case 'few':
      return `${n} دقايق`;
    default:
      return `${n} دقيقة`;
  }
}

/** Number of products: منتج واحد، منتجين، 3 منتجات، 11 منتج. */
export function productCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'منتج واحد';
    case 'two':
      return 'منتجين';
    case 'few':
      return `${n} منتجات`;
    default:
      return `${n} منتج`;
  }
}

/** Number of price changes: تغيير واحد، تغييرين، 3 تغييرات، 11 تغيير. */
export function changeCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'تغيير واحد';
    case 'two':
      return 'تغييرين';
    case 'few':
      return `${n} تغييرات`;
    default:
      return `${n} تغيير`;
  }
}

/** Number of times (purchases from a supplier): مرة واحدة، مرتين، 3 مرات، 11 مرة. */
export function times(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'مرة واحدة';
    case 'two':
      return 'مرتين';
    case 'few':
      return `${n} مرات`;
    default:
      return `${n} مرة`;
  }
}

/** Number of sales: بيعة واحدة، بيعتين، 3 بيعات، 11 بيعة. */
export function salesCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'بيعة واحدة';
    case 'two':
      return 'بيعتين';
    case 'few':
      return `${n} بيعات`;
    default:
      return `${n} بيعة`;
  }
}

/** Number of barcode stickers: ملصق واحد، ملصقين، 3 ملصقات، 11 ملصق. */
export function stickerCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'ملصق واحد';
    case 'two':
      return 'ملصقين';
    case 'few':
      return `${n} ملصقات`;
    default:
      return `${n} ملصق`;
  }
}

/** Unsent sales waiting on the device: بيعة واحدة مستنية، بيعتين مستنيين، 3 بيعات مستنية، 11 بيعة مستنية. */
export function waitingSales(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'بيعة واحدة مستنية';
    case 'two':
      return 'بيعتين مستنيين';
    case 'few':
      return `${n} بيعات مستنية`;
    default:
      return `${n} بيعة مستنية`;
  }
}

/** Number of days: يوم واحد، يومين، 3 أيام، 11 يوم. */
export function days(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'يوم واحد';
    case 'two':
      return 'يومين';
    case 'few':
      return `${n} أيام`;
    default:
      return `${n} يوم`;
  }
}

/** Number of owner alerts: تنبيه واحد، تنبيهين، 3 تنبيهات، 11 تنبيه. */
export function alertCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'تنبيه واحد';
    case 'two':
      return 'تنبيهين';
    case 'few':
      return `${n} تنبيهات`;
    default:
      return `${n} تنبيه`;
  }
}

/** Number of operations in the log: عملية واحدة، عمليتين، 3 عمليات، 11 عملية. */
export function operationCount(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'عملية واحدة';
    case 'two':
      return 'عمليتين';
    case 'few':
      return `${n} عمليات`;
    default:
      return `${n} عملية`;
  }
}

/** Hours: ساعة واحدة، ساعتين، 3 ساعات، 11 ساعة. */
export function hours(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'ساعة واحدة';
    case 'two':
      return 'ساعتين';
    case 'few':
      return `${n} ساعات`;
    default:
      return `${n} ساعة`;
  }
}

/** Parked sales on the device: بيعة واحدة مركونة، بيعتين مركونين، 3 بيعات مركونة، 11 بيعة مركونة. */
export function parkedSales(n: number): string {
  switch (rules.select(n)) {
    case 'one':
      return 'بيعة واحدة مركونة';
    case 'two':
      return 'بيعتين مركونين';
    case 'few':
      return `${n} بيعات مركونة`;
    default:
      return `${n} بيعة مركونة`;
  }
}
