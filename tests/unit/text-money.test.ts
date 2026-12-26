import { describe, expect, it } from "vitest";
import { applyDiscount, money, moneyExact, moneyInput, parseMoney, parsePercent, percent } from "@/lib/money";
import { payLink } from "@/lib/pay-links";
import { brandKey, lastDay, safeUrl, slugify, titleFromUrl } from "@/lib/text";

describe("money", () => {
  it("reads prices the way people type them", () => {
    expect(["249.95", "$1,249.95", " 60 ", "0.5", "1249"].map(parseMoney)).toEqual([24995, 124995, 6000, 50, 124900]);
    expect(["", "free", "-5", "1.999", "12,34", "$", "1e5"].map(parseMoney)).toEqual([null, null, null, null, null, null, null]);
  });
  it("reads discounts, and refuses ones that can't be", () => {
    expect(["40", "40%", "37.5 %"].map(parsePercent)).toEqual([4000, 4000, 3750]);
    expect(["0", "100", "140", "half", "-10"].map(parsePercent)).toEqual([null, null, null, null, null]);
  });
  it("writes them back", () => {
    expect([money(25000), money(24995), moneyExact(25000), moneyInput(24995), moneyInput(null), percent(3750)]).toEqual(["$250", "$249.95", "$250.00", "249.95", "", "37.5%"]);
  });
  it("discounts without drifting", () => expect([applyDiscount(9999, 3333), applyDiscount(100, 5000)]).toEqual([6666, 50]));
});

describe("brands", () => {
  it("knows one brand written many ways", () => {
    expect(new Set(["Arc'teryx", "ARCTERYX", "Arc’teryx Equipment Inc."].map(brandKey)).size).toBe(1);
    expect(brandKey("The North Face")).toBe(brandKey("north face"));
    expect(brandKey("Fjällräven")).toBe("fjallraven");
  });
  it("doesn't confuse different ones, or lose a name made of dropped words", () => {
    expect(brandKey("Black Diamond")).not.toBe(brandKey("Black Crows"));
    expect(brandKey("The Company")).not.toBe("");
  });
  it("makes tidy addresses", () => expect(slugify("Smith & Sons’ 10° Bag")).toBe("smith-and-sons-10-bag"));
});

describe("links", () => {
  it("accepts only real web addresses", () => {
    expect(safeUrl("example.com/a")).toBe("https://example.com/a");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://user:pw@example.com", "localhost", "", "not a link"]) expect(safeUrl(bad)).toBeNull();
  });
  it("reads a name from a link's own words", () => {
    expect(titleFromUrl("https://www.example.com/en-us/p/mens/mens-1996-retro-jacket-NF0A3C8D?color=JK3")).toBe("Mens 1996 Retro Jacket");
    expect(titleFromUrl("https://example.com/p/12345678")).toBe("");
  });
  it("fills in the amount for each payment app", () => {
    expect(payLink("venmo", "@walt-t", 17907, 12)).toBe("https://venmo.com/walt-t?txn=pay&amount=179.07&note=PRODEAL%20%2312");
    expect(payLink("cashapp", "$walt", 5000, 1)).toBe("https://cash.app/$walt/50.00");
    expect(payLink("paypal", "walt", 99, 1)).toBe("https://paypal.me/walt/0.99");
    expect(payLink("zelle", "walt@example.test", 99, 1)).toBeNull();
    expect(payLink("venmo", "walt/../evil?x", 99, 1)).toBeNull();
  });
});

it("shows an expiry as the last day it covers", () => expect([lastDay(new Date("2027-01-01T07:00:00Z")), lastDay(null)]).toEqual(["2026-12-31", ""]));
