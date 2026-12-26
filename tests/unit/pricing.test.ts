import { describe, expect, it } from "vitest";
import { dealText, estimate, quoteRows, quoteTotal, rangeText } from "@/lib/pricing";

describe("estimates", () => {
  it("comes from the usual discount, as a range when that varies", () => {
    expect(estimate(20000, { minBps: 4000, maxBps: null })).toEqual({ lowCents: 12000, highCents: 12000 });
    expect(estimate(20000, { minBps: 3000, maxBps: 5000 })).toEqual({ lowCents: 10000, highCents: 14000 });
  });
  it("is never made up without a price and a discount", () => {
    expect(estimate(null, { minBps: 4000, maxBps: null })).toBeNull();
    expect(estimate(20000, { minBps: null, maxBps: null })).toBeNull();
    expect(estimate(20000, null)).toBeNull();
  });
  it("reads the way people say it", () => {
    expect([dealText({ minBps: 5000, maxBps: null }), dealText({ minBps: 3000, maxBps: 5000 }), dealText({ minBps: 3750, maxBps: 3750 }), dealText({ minBps: null, maxBps: null })]).toEqual(["50%", "30 to 50%", "37.5%", ""]);
    expect([rangeText(12000, 12000), rangeText(12000, 14050)]).toEqual(["$120", "$120 to $140.50"]);
  });
});

it("adds up a quote to the cent", () => {
  const q = { quantity: 3, priceCents: 1999, shippingCents: 0, taxCents: 501 };
  expect(quoteTotal(q)).toBe(6498);
  expect(quoteRows(q)).toEqual([["3 at $19.99", "$59.97"], ["Shipping", "Free"], ["Tax", "$5.01"], ["Total", "$64.98"]]);
});
