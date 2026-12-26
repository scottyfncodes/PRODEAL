import { describe, expect, it } from "vitest";
import { providerForUrl } from "@/lib/connections";
import { readListing, readPage, splitBrand } from "@/lib/listing";

const BRANDS = ["Smith", "The North Face", "Granite Peak"];
const read = (text: string) => readListing(text, BRANDS);

describe("reading a pasted page", () => {
  it("fills in what's plainly there", () => {
    expect(read("Home\nHelmets\nSmith\nVantage MIPS Helmet\n4.8 (120 reviews)\nMSRP $270.00\nYour price $162.00\nSave $108\nFree shipping over $99\nSize\nS\nM\nL\nAdd to cart"))
      .toEqual({ brand: "Smith", name: "Vantage MIPS Helmet", msrpCents: 27000, priceCents: 16200, sizes: ["S", "M", "L"] });
    expect(read("The North Face Summit Jacket\n$1,250.00 $750.00\nSizes: XS, S, 2XL")).toEqual({ brand: "The North Face", name: "Summit Jacket", msrpCents: 125000, priceCents: 75000, sizes: ["XS", "S", "2XL"] });
    expect(read("Trail Boot\nGranite Peak\n$180\n$108\nSelect a size\n9\n9.5\n10\nDetails")).toMatchObject({ brand: "Granite Peak", name: "Trail Boot", sizes: ["9", "9.5", "10"] });
  });
  it("takes labels on the line above", () => {
    expect(read("Wool Hat\nRetail\n$40\nPro price\n$22\nBundle\n$55")).toMatchObject({ msrpCents: 4000, priceCents: 2200 });
  });
  it("leaves out what it can't be sure of", () => {
    expect(read("Wool Hat\n$40")).toMatchObject({ msrpCents: null, priceCents: null, name: "Wool Hat" });
    expect(read("Wool Hat\n$40\n$22\n$31")).toMatchObject({ msrpCents: null, priceCents: null });
    // Two different "retail" prices: some other item is on the page.
    expect(read("Wool Hat\nMSRP $40\nYour price $22\nYou may like\nMSRP $90\nYour price $60")).toMatchObject({ msrpCents: null, priceCents: null });
    expect(read("Wool Hat\nRetail $20\nYour price $30\nBundle $99")).toMatchObject({ msrpCents: null, priceCents: null });
    expect(read("Nothing to see here")).toMatchObject({ msrpCents: null, priceCents: null, sizes: [] });
    expect(read("")).toEqual({ brand: "", name: "", msrpCents: null, priceCents: null, sizes: [] });
  });
  it("doesn't mistake a saving or a shipping offer for a price", () => {
    expect(read("Wool Hat\nMSRP $40\nYou save $18\n$8 shipping\nSpend $75 for free shipping")).toMatchObject({ msrpCents: 4000, priceCents: null });
    expect(read("Wool Hat\n$40\n$10 off")).toMatchObject({ msrpCents: null, priceCents: null });
  });
  it("stays quick on a huge paste", () => {
    const t = performance.now(); read("Size $ save ".repeat(200_000)); expect(performance.now() - t).toBeLessThan(500);
  });
});

it("finds the longest brand a title starts with", () => {
  expect(splitBrand("North Face Mens 1996 Jacket", BRANDS)).toEqual({ brand: "The North Face", name: "Mens 1996 Jacket" });
  expect(splitBrand("Mens Jacket", BRANDS)).toEqual({ brand: "", name: "Mens Jacket" });
  expect(splitBrand("", BRANDS)).toEqual({ brand: "", name: "" });
});

it("knows whose page a link is", () => {
  const of = (url: string) => providerForUrl(url)?.slug;
  expect(of("https://www.expertvoice.com/product/1")).toBe("expertvoice");
  expect(of("https://outdoorprolink.com/x")).toBe("outdoor-prolink");
  expect(of("https://outdoorprolink.com/pursuit-prolink/x")).toBe("pursuit-prolink");
  expect(of("https://expertvoice.com.evil.example/x")).toBeUndefined();
});

describe("reading a whole page of items", () => {
  const page = (text: string) => readPage(text, BRANDS).map((i) => [i.brand, i.name, i.msrpCents, i.priceCents, i.soldOut]);
  it("finds each item and its prices", () => {
    expect(page("Home\nHelmets\n24 items\nFilter\nSmith\nVantage MIPS Helmet\n4.8 (120)\nMSRP $270.00\nYour price $162.00\nSave 40%\nQuick view\nSmith\nLevel Helmet\nMSRP $200.00\nYour price $120.00\nAdd to cart\nGranite Peak\nTrail Boot\n$180\n$108\nAbout us\nContact"))
      .toEqual([["Smith", "Vantage MIPS Helmet", 27000, 16200, false], ["Smith", "Level Helmet", 20000, 12000, false], ["Granite Peak", "Trail Boot", 18000, 10800, false]]);
  });
  it("takes labels on their own lines, and names in front of prices", () => {
    expect(page("Wool Hat\nRetail\n$40\nPro price\n$22\nWool Sock\nRetail\n$20\nPro price\n$11")).toEqual([["", "Wool Hat", 4000, 2200, false], ["", "Wool Sock", 2000, 1100, false]]);
    expect(page("Smith Wool Hat $40 $22\nSmith Wool Sock $20 $11")).toEqual([["Smith", "Wool Hat", 4000, 2200, false], ["Smith", "Wool Sock", 2000, 1100, false]]);
  });
  it("learns a brand it hasn't seen when it sits over every name", () => {
    expect(page("Quiet Co\nWool Hat\n$40\n$22\nQuiet Co\nWool Sock\n$20\n$11").map((r) => r[0])).toEqual(["Quiet Co", "Quiet Co"]);
    expect(page("Great find\nWool Hat\n$40\n$22\nStaff pick\nWool Sock\n$20\n$11").map((r) => r[0])).toEqual(["", ""]);
  });
  it("leaves blanks where the page doesn't say", () => {
    expect(page("Wool Hat\n$40\nWool Sock\n$20 - $30\nWool Cap\nMSRP $30\nYour price $12")).toEqual([["", "Wool Cap", 3000, 1200, false]]);
    expect(page("Wool Hat\nMSRP $40\nWool Cap\nMSRP $30\nYour price $12")).toEqual([["", "Wool Hat", 4000, null, false], ["", "Wool Cap", 3000, 1200, false]]);
    expect(page("Nothing here\nat all")).toEqual([]);
  });
  it("says so when a sold-out mark could belong to either neighbor", () => {
    expect(page("Wool Hat\nSold out\nMSRP $40\nYour price $22\nWool Cap\nMSRP $30\nYour price $12").map((r) => r[4])).toEqual([true, false]);
    expect(page("Wool Hat\nMSRP $40\nYour price $22\nSold out\nWool Cap\nMSRP $30\nYour price $12").map((r) => r[4])).toEqual(["maybe", false]);
    expect(page("Wool Hat\nMSRP $40\nYour price $22\nWool Cap\nMSRP $30\nYour price $12\nSold out").map((r) => r[4])).toEqual([false, true]);
  });
  it("lists an item once, and stays quick on a huge paste", () => {
    expect(page("Wool Hat\n$40\n$22\nWool Hat\n$40\n$22")).toHaveLength(1);
    const t = performance.now(); readPage("Wool Hat\nSize $ save\n$40\n$22\n".repeat(40_000), BRANDS); expect(performance.now() - t).toBeLessThan(1500);
  });
});

it("doesn't read a price range as two prices", () => {
  expect(read("Wool Hat\nMSRP $40\n$20 - $30")).toMatchObject({ msrpCents: 4000, priceCents: null });
});
