// Money is always an integer number of piasters (1 EGP = 100 piasters). Never floats.

const grouping = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** 125000 → "1,250"; 125050 → "1,250.50" */
export function formatAmount(piasters: number): string {
  if (!Number.isInteger(piasters)) throw new Error(`Money must be whole piasters, got ${piasters}`);
  const pounds = piasters / 100;
  return piasters % 100 === 0 ? grouping.format(pounds) : pounds.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 125000 → "1,250 ج.م." */
export function formatMoney(piasters: number): string {
  return `${formatAmount(piasters)} ج.م.`;
}

/**
 * What someone typed (pounds) → piasters. Accepts "1250", "1,250", "1250.5", Arabic digits "١٢٥٠".
 * Returns null when it is not a valid non-negative amount with at most 2 decimals.
 */
export function parsePounds(input: string): number | null {
  const western = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫]/g, '.')
    .replace(/[,٬]/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(western);
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const piasters = whole * 100 + fraction;
  return Number.isSafeInteger(piasters) ? piasters : null;
}
