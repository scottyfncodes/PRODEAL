import { applyDiscount, money, moneyExact, percent } from "./money";

/**
 * The only place a price is worked out. There are two kinds:
 * an estimate, from a brand's typical discount, which always says so;
 * and a quote, typed in by the owner after checking, which is the price.
 */

export interface Deal { minBps: number | null; maxBps: number | null }

/** The price of one after a typical discount. When the discount varies, so does the estimate. */
export function estimate(retailCents: number | null, deal: Deal | null): { lowCents: number; highCents: number } | null {
  if (!retailCents || !deal?.minBps) return null;
  return { lowCents: applyDiscount(retailCents, Math.max(deal.minBps, deal.maxBps ?? 0)), highCents: applyDiscount(retailCents, deal.minBps) };
}

/** What a requester is told about a brand's discount: only a number the owner confirmed, or that there isn't one yet. */
export const offText = (deal: Deal): string => (deal.minBps === null ? "Price on request" : `${dealText(deal)} off`);

/** "50%" or "30 to 50%". */
export const dealText = ({ minBps, maxBps }: Deal): string =>
  minBps === null ? "" : maxBps !== null && maxBps > minBps ? `${percent(minBps).replace("%", "")} to ${percent(maxBps)}` : percent(minBps);

/** "$125", or "$125 to $175" when the discount varies. */
export const rangeText = (lowCents: number, highCents: number): string => (lowCents === highCents ? money(lowCents) : `${money(lowCents)} to ${money(highCents)}`);

export interface Quote { quantity: number; priceCents: number; shippingCents: number; taxCents: number }

export const quoteTotal = (q: Quote): number => q.priceCents * q.quantity + q.shippingCents + q.taxCents;

/** The sum as rows, the same on screen, in a message and in an email. */
export function quoteRows(q: Quote): [label: string, amount: string][] {
  return [
    [q.quantity > 1 ? `${q.quantity} at ${moneyExact(q.priceCents)}` : "Price", moneyExact(q.priceCents * q.quantity)],
    ["Shipping", q.shippingCents ? moneyExact(q.shippingCents) : "Free"],
    ["Tax", q.taxCents ? moneyExact(q.taxCents) : "None"],
    ["Total", moneyExact(quoteTotal(q))],
  ];
}
