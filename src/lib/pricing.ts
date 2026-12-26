import { applyDiscount } from "./money";

/**
 * The one place a price is worked out.
 *
 * A price is CONFIRMED only when someone checked that product's price: a manual
 * price, or a product offer marked confirmed. A brand-wide discount, however
 * certain, only ever gives an ESTIMATE, because brands exclude individual items.
 *
 * Choosing between sources: the lowest confirmed price wins. Estimates are used
 * only when nothing is confirmed, so a hopeful guess never hides a real price.
 */

export type Confidence = "REPORTED" | "CONFIRMED";
export type RecipientPolicy = "UNREVIEWED" | "ALLOWED" | "MEMBER_ONLY" | "GIFTABLE_ONLY";

/** How long a giftable mark is believed. Programs change them often, so an old one has to be looked at again. */
export const GIFT_DAYS = 14;

export interface SourceTerms {
  id: string;
  name: string;
  active: boolean;
  defaultBps: number | null;
  recipientPolicy: RecipientPolicy;
  expiresAt: Date | null;
}

export interface BrandTerms {
  source: SourceTerms;
  minBps: number | null;
  active: boolean;
  excludedCategories: string[];
  expiresAt: Date | null;
  /** A friends-and-family event: its own rate, and when it ends. */
  giftBps: number | null;
  giftUntil: Date | null;
}

export interface ProductTerms {
  source: SourceTerms;
  priceCents: number | null;
  bps: number | null;
  excluded: boolean;
  confidence: Confidence;
  expiresAt: Date | null;
  /** When the owner last saw it marked giftable. */
  giftSeenAt: Date | null;
}

export interface PricingInput {
  msrpCents: number;
  categorySlugs: string[];
  overrideCents: number | null;
  overrideUntil: Date | null;
  brandOffers: BrandTerms[];
  productOffers: ProductTerms[];
}

export type PriceState = "CONFIRMED" | "ESTIMATED" | "UNPRICED";

export interface Candidate {
  sourceId: string;
  sourceName: string;
  cents: number;
  state: "CONFIRMED" | "ESTIMATED";
  /** The owner has not said whether this program allows buying for someone else. */
  needsReview: boolean;
}

export interface Rejection {
  sourceId: string;
  sourceName: string;
  why: "inactive" | "expired" | "member-only" | "not-giftable" | "gift-unchecked" | "excluded" | "no-rate" | "above-retail";
}

export interface Quote {
  state: PriceState;
  msrpCents: number;
  /** Null when there is no discount to offer. */
  cents: number | null;
  savingsCents: number;
  savingsBps: number;
  sourceName: string | null;
  /** The program behind the price. Null for a price set by hand, which doesn't say how it will be bought. */
  sourceId: string | null;
  /** The winning price comes from a program whose recipient rules are unreviewed. */
  needsReview: boolean;
  candidates: Candidate[];
  rejected: Rejection[];
}

const isPast = (d: Date | null, now: Date) => d !== null && d.getTime() <= now.getTime();
/** Too long since someone looked for it to still be relied on. */
export const isStale = (seen: Date, now: Date = new Date()) => now.getTime() - seen.getTime() > GIFT_DAYS * 864e5;

/**
 * Why a GIFTABLE_ONLY program may be used to buy this for someone else, if it may:
 * the item itself is marked giftable, or its brand is running a friends-and-family event.
 */
export function giftBasis(own: ProductTerms | undefined, brand: BrandTerms | undefined, categorySlugs: string[], now: Date = new Date()): "item" | "event" | "stale" | null {
  if (own?.excluded) return null;
  const marked = own?.giftSeenAt && !isPast(own.expiresAt, now) ? own.giftSeenAt : null;
  if (marked && !isStale(marked, now)) return "item";
  const event = brand?.active && brand.giftUntil && !isPast(brand.giftUntil, now) && !isPast(brand.expiresAt, now) && !brand.excludedCategories.some((c) => categorySlugs.includes(c));
  return event ? "event" : marked ? "stale" : null;
}

export function quote(input: PricingInput, now: Date = new Date()): Quote {
  const candidates: Candidate[] = [];
  const rejected: Rejection[] = [];
  const bySource = new Map(input.productOffers.map((o) => [o.source.id, o]));
  const brandBySource = new Map(input.brandOffers.map((o) => [o.source.id, o]));

  for (const id of new Set([...bySource.keys(), ...brandBySource.keys()])) {
    const own = bySource.get(id);
    const brand = brandBySource.get(id);
    const source = (own ?? brand)!.source;
    const reject = (why: Rejection["why"]) => rejected.push({ sourceId: id, sourceName: source.name, why });

    if (!source.active) { reject("inactive"); continue; }
    if (isPast(source.expiresAt, now)) { reject("expired"); continue; }
    if (source.recipientPolicy === "MEMBER_ONLY") { reject("member-only"); continue; }
    // An exclusion stands even if the row that recorded it has since expired.
    if (own?.excluded) { reject("excluded"); continue; }
    const gift = source.recipientPolicy === "GIFTABLE_ONLY" ? giftBasis(own, brand, input.categorySlugs, now) : null;
    if (source.recipientPolicy === "GIFTABLE_ONLY" && gift !== "item" && gift !== "event") { reject(gift === "stale" ? "gift-unchecked" : "not-giftable"); continue; }

    let cents: number | null = null;
    let confirmed = false;

    const ownIsLive = own !== undefined && !isPast(own.expiresAt, now);
    if (gift === "event") {
      // The event has its own terms. The member's own price is not what a friend pays.
      if (brand!.giftBps !== null) cents = applyDiscount(input.msrpCents, brand!.giftBps);
    } else if (ownIsLive && own.priceCents !== null) {
      cents = own.priceCents;
      confirmed = own.confidence === "CONFIRMED";
    } else if (ownIsLive && own.bps !== null) {
      cents = applyDiscount(input.msrpCents, own.bps);
      confirmed = own.confidence === "CONFIRMED";
    } else if (brand) {
      if (!brand.active) { reject("inactive"); continue; }
      if (isPast(brand.expiresAt, now)) { reject("expired"); continue; }
      if (brand.excludedCategories.some((c) => input.categorySlugs.includes(c))) { reject("excluded"); continue; }
      // A range is quoted at its low end: the customer is never promised more than the least it could be.
      const bps = brand.minBps ?? source.defaultBps;
      if (bps !== null) cents = applyDiscount(input.msrpCents, bps);
    } else if (own && !ownIsLive) {
      reject("expired"); continue;
    }

    if (cents === null) { reject("no-rate"); continue; }
    if (cents >= input.msrpCents) { reject("above-retail"); continue; }

    const needsReview = source.recipientPolicy === "UNREVIEWED";
    candidates.push({
      sourceId: id,
      sourceName: source.name,
      cents,
      // Until the program's rules are read, its price stays an estimate.
      state: confirmed && !needsReview ? "CONFIRMED" : "ESTIMATED",
      needsReview,
    });
  }

  candidates.sort((a, b) => (a.state === b.state ? a.cents - b.cents : a.state === "CONFIRMED" ? -1 : 1));

  const override = input.overrideCents !== null && !isPast(input.overrideUntil, now) ? input.overrideCents : null;
  const best = candidates[0] ?? null;
  const cents = override ?? best?.cents ?? null;
  const savingsCents = cents === null ? 0 : Math.max(0, input.msrpCents - cents);

  return {
    state: override !== null ? "CONFIRMED" : (best?.state ?? "UNPRICED"),
    msrpCents: input.msrpCents,
    cents,
    savingsCents,
    savingsBps: input.msrpCents > 0 ? Math.round((savingsCents * 10000) / input.msrpCents) : 0,
    sourceName: override !== null ? "Your price" : (best?.sourceName ?? null),
    sourceId: override !== null ? null : (best?.sourceId ?? null),
    needsReview: override === null && (best?.needsReview ?? false),
    candidates,
    rejected,
  };
}

// ---------------------------------------------------------------- totals

export interface Line {
  quantity: number;
  msrpCents: number;
  cents: number | null;
  state: PriceState;
}

export interface Totals {
  units: number;
  retailCents: number;
  /** Priced lines only. */
  subtotalCents: number;
  savingsCents: number;
  /** Lines with no price yet: they are listed, never counted as free. */
  unpricedLines: number;
  hasEstimates: boolean;
}

export function totals(lines: Line[]): Totals {
  const t: Totals = { units: 0, retailCents: 0, subtotalCents: 0, savingsCents: 0, unpricedLines: 0, hasEstimates: false };
  for (const l of lines) {
    t.units += l.quantity;
    t.retailCents += l.msrpCents * l.quantity;
    if (l.cents === null) {
      t.unpricedLines += 1;
      continue;
    }
    t.subtotalCents += l.cents * l.quantity;
    t.savingsCents += Math.max(0, l.msrpCents - l.cents) * l.quantity;
    if (l.state !== "CONFIRMED") t.hasEstimates = true;
  }
  return t;
}

/** A cart's totals. Lines that can no longer be bought are left out. */
export function cartTotals(lines: { quantity: number; gone: boolean; card: { price: { msrpCents: number; cents: number | null; state: PriceState } } }[]): Totals {
  return totals(lines.filter((l) => !l.gone).map((l) => ({ quantity: l.quantity, ...l.card.price })));
}
