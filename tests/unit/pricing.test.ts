import { describe, expect, it } from "vitest";
import { cartTotals, quote, totals, type BrandTerms, type PricingInput, type ProductTerms, type SourceTerms } from "@/lib/pricing";

const NOW = new Date("2026-12-25T18:00:00Z"), PAST = new Date("2026-12-01T00:00:00Z"), FUTURE = new Date("2027-02-01T00:00:00Z");
const source = (id: string, o: Partial<SourceTerms> = {}): SourceTerms => ({ id, name: id, active: true, defaultBps: null, recipientPolicy: "ALLOWED", expiresAt: null, ...o });
const brand = (s: SourceTerms, minBps: number | null, o: Partial<BrandTerms> = {}): BrandTerms => ({ source: s, minBps, active: true, excludedCategories: [], expiresAt: null, ...o });
const item = (s: SourceTerms, o: Partial<ProductTerms> = {}): ProductTerms => ({ source: s, priceCents: null, bps: null, excluded: false, confidence: "CONFIRMED", expiresAt: null, ...o });
const q = (o: Partial<PricingInput>) => quote({ msrpCents: 20000, categorySlugs: [], overrideCents: null, overrideUntil: null, brandOffers: [], productOffers: [], ...o }, NOW);

describe("what counts as confirmed", () => {
  it("calls a brand-wide discount an estimate, however sure it is", () => {
    expect(q({ brandOffers: [brand(source("a"), 5000)] })).toMatchObject({ state: "ESTIMATED", cents: 10000, savingsCents: 10000, savingsBps: 5000 });
  });
  it("confirms a checked price on the product itself", () => {
    expect(q({ productOffers: [item(source("a"), { priceCents: 11999 })] })).toMatchObject({ state: "CONFIRMED", cents: 11999, sourceName: "a" });
  });
  it("keeps an unchecked product price an estimate", () => {
    expect(q({ productOffers: [item(source("a"), { priceCents: 11999, confidence: "REPORTED" })] }).state).toBe("ESTIMATED");
  });
  it("never confirms a price from a program whose rules are unread", () => {
    expect(q({ productOffers: [item(source("a", { recipientPolicy: "UNREVIEWED" }), { priceCents: 9000 })] })).toMatchObject({ state: "ESTIMATED", needsReview: true });
  });
  it("offers nothing from a program that is for the member alone", () => {
    const own = source("a", { recipientPolicy: "MEMBER_ONLY" });
    expect(q({ brandOffers: [brand(own, 6000)], productOffers: [item(own, { priceCents: 5000 })] })).toMatchObject({ state: "UNPRICED", cents: null, rejected: [{ why: "member-only" }] });
  });
});

describe("choosing between programs", () => {
  it("takes the lowest confirmed price", () => {
    expect(q({ productOffers: [item(source("a"), { priceCents: 12000 }), item(source("b"), { priceCents: 11000 })] })).toMatchObject({ cents: 11000, sourceName: "b" });
  });
  it("prefers a confirmed price over a lower guess", () => {
    expect(q({ brandOffers: [brand(source("a"), 7000)], productOffers: [item(source("b"), { priceCents: 12000 })] })).toMatchObject({ cents: 12000, state: "CONFIRMED" });
  });
  it("takes the best estimate when nothing is confirmed", () => {
    expect(q({ brandOffers: [brand(source("a"), 4000), brand(source("b"), 5000)] })).toMatchObject({ cents: 10000, sourceName: "b", state: "ESTIMATED" });
  });
  it("lets a price set by hand beat everything until it lapses", () => {
    const offers = { productOffers: [item(source("a"), { priceCents: 9000 })] };
    expect(q({ ...offers, overrideCents: 9500, overrideUntil: FUTURE })).toMatchObject({ cents: 9500, state: "CONFIRMED", sourceName: "Your price", sourceId: null });
    expect(q({ ...offers, overrideCents: 9500, overrideUntil: PAST })).toMatchObject({ cents: 9000, sourceName: "a" });
  });
});

describe("terms", () => {
  it("falls back to the program's usual rate, and quotes a range at its low end", () => {
    expect(q({ brandOffers: [brand(source("a", { defaultBps: 4000 }), null)] }).cents).toBe(12000);
    expect(q({ brandOffers: [brand(source("a", { defaultBps: 4000 }), 2500)] }).cents).toBe(15000);
  });
  it("honours exclusions by product and by category", () => {
    const a = source("a");
    expect(q({ brandOffers: [brand(a, 5000)], productOffers: [item(a, { excluded: true })] }).state).toBe("UNPRICED");
    expect(q({ categorySlugs: ["footwear"], brandOffers: [brand(a, 5000, { excludedCategories: ["footwear"] })] }).state).toBe("UNPRICED");
    expect(q({ categorySlugs: ["apparel"], brandOffers: [brand(a, 5000, { excludedCategories: ["footwear"] })] }).cents).toBe(10000);
  });
  it("drops anything expired or switched off", () => {
    expect(q({ brandOffers: [brand(source("a", { expiresAt: PAST }), 5000)] }).cents).toBeNull();
    expect(q({ brandOffers: [brand(source("a", { active: false }), 5000)] }).cents).toBeNull();
    expect(q({ brandOffers: [brand(source("a"), 5000, { expiresAt: PAST })] }).cents).toBeNull();
    expect(q({ brandOffers: [brand(source("a"), 5000, { expiresAt: FUTURE })] }).cents).toBe(10000);
  });
  it("falls back to the brand's rate when a product's own price expires", () => {
    const a = source("a");
    expect(q({ brandOffers: [brand(a, 4000)], productOffers: [item(a, { priceCents: 8000, expiresAt: PAST })] })).toMatchObject({ cents: 12000, state: "ESTIMATED" });
  });
  it("ignores a price that isn't below retail, and admits when there is no rate", () => {
    expect(q({ productOffers: [item(source("a"), { priceCents: 20000 })] })).toMatchObject({ state: "UNPRICED", savingsCents: 0, rejected: [{ why: "above-retail" }] });
    expect(q({ brandOffers: [brand(source("a"), null)] })).toMatchObject({ state: "UNPRICED", rejected: [{ why: "no-rate" }] });
  });
  it("rounds to the nearest cent", () => {
    expect(q({ msrpCents: 4995, brandOffers: [brand(source("a"), 5000)] }).cents).toBe(2498);
    expect(q({ msrpCents: 3333, brandOffers: [brand(source("a"), 4000)] }).cents).toBe(2000);
  });
});

describe("totals", () => {
  it("adds quantities and savings, and never counts an unpriced line as free", () => {
    expect(totals([
      { quantity: 2, msrpCents: 10000, cents: 6000, state: "CONFIRMED" },
      { quantity: 1, msrpCents: 5000, cents: 3000, state: "ESTIMATED" },
      { quantity: 3, msrpCents: 1000, cents: null, state: "UNPRICED" },
    ])).toEqual({ units: 6, retailCents: 28000, subtotalCents: 15000, savingsCents: 10000, unpricedLines: 1, hasEstimates: true });
  });
  it("leaves what can't be bought out of the cart's total", () => {
    const price = { msrpCents: 1000, cents: 500, state: "CONFIRMED" as const };
    expect(cartTotals([{ quantity: 1, gone: false, card: { price } }, { quantity: 9, gone: true, card: { price } }])).toMatchObject({ units: 1, subtotalCents: 500 });
  });
});
