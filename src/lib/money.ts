/** Money is integer cents everywhere. Discounts are basis points: 5000 is 50%. */

const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$250" for whole dollars, "$249.95" otherwise. */
export function money(cents: number): string {
  return cents % 100 === 0 ? whole.format(cents / 100) : exact.format(cents / 100);
}

/** Always two decimals, for totals that line up in a column. */
export function moneyExact(cents: number): string {
  return exact.format(cents / 100);
}

/** "1,249.95" or "$1,249.95" to 124995. Null when it is not a price. */
export function parseMoney(input: string): number | null {
  const text = input.trim().replace(/^\$/, "").replace(/,(?=\d{3}(\D|$))/g, "").trim();
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** "40", "40%" or "37.5 %" to basis points. Null when it is not a discount. */
export function parsePercent(input: string): number | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?\s*%?$/.exec(input.trim());
  if (!m) return null;
  const bps = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bps > 0 && bps < 10000 ? bps : null;
}

/** 5000 to "50%", 3750 to "37.5%". */
export function percent(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/** The price after a discount, rounded to the nearest cent. */
export function applyDiscount(cents: number, bps: number): number {
  return Math.round((cents * (10000 - bps)) / 10000);
}

/** Cents as an input value: 24995 to "249.95", 25000 to "250". */
export function moneyInput(cents: number | null | undefined): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}
