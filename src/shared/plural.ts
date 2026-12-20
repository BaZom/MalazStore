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
