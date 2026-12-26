import { describe, expect, it } from "vitest";
import { colorFamily, compareSizes } from "@/lib/catalog";
import { categoriesFor, mergeRetail, readRetail, retailKey, retailName, SEARCHES, sizeLabel, storeOffer } from "@/lib/retail";
import raw from "../retail-fixture.json";

const one = (id: string, change: object = {}) => readRetail({ ...raw.find((r) => r.id === id)!, ...change });
const offer = (o: object) => [{ url: "https://x.example", domain: "thenorthface.com", price: { price: 100, currency: "USD" }, availability: "InStock", condition: "new", ...o }];

describe("a retail listing", () => {
  it("takes the store's regular price, before any sale", () => {
    expect(one("aaa111")).toMatchObject({ name: "Men's Test Ridge Down Jacket", regularCents: 30000, saleCents: null, inStock: true });
    expect(one("aaa222")).toMatchObject({ regularCents: 30000, saleCents: 24000 });
  });
  it("never guesses a regular price it isn't given", () => {
    expect(one("bbb111")).toMatchObject({ name: "Women's Test Glade GORE-TEX Pants", regularCents: null, saleCents: 11998 });
  });
  it("only believes The North Face's own new, dollar offers", () => {
    expect(one("eee111")).toBeNull();
    for (const o of [{ domain: "thenorthface.com.evil.example" }, { condition: "used" }, { price: { price: 100, currency: "CAD" } }, { price: { price: "100", currency: "USD" } }, { price: null }]) expect(storeOffer({ offers: offer(o) })).toBeNull();
    expect(one("aaa111", { brands: [{ name: "Somebody Else" }] })).toBeNull();
    for (const junk of [null, 3, "x", [], {}, { id: "a", offers: "no" }]) expect(readRetail(junk)).toBeNull();
  });
  it("drops sizes that don't exist and names the rest one way", () => {
    expect(one("aaa111")!.sizes).toEqual([{ size: "S", availability: "AVAILABLE" }, { size: "M", availability: "UNAVAILABLE" }, { size: "L", availability: "AVAILABLE" }]);
    expect(one("aaa222")!.sizes.map((s) => s.size)).toEqual(["S", "M", "L"]);
  });
  it("doesn't call a size in stock when the count covers other shops or colors", () => {
    expect(one("aaa111", { offers: [...offer({}), ...offer({ domain: "other.example" })] })!.sizes[0].availability).toBe("UNKNOWN");
    expect(one("fff111")).toMatchObject({ colors: ["Stone Gray", "Black"], sizes: [{ size: "7", availability: "UNKNOWN" }, { size: "7.5", availability: "UNKNOWN" }], categories: ["footwear", "hiking"] });
  });
  it("uses only the service's own photos, the main one first", () => {
    expect(one("aaa111")!.images.map((i) => i.url)).toEqual(["https://cdn.trychannel3.com/aaa111.webp", "https://cdn.trychannel3.com/aaa111-2.webp"]);
  });
  it("sets aside kids' things, and a duffel that doesn't say which size", () => {
    expect(one("ddd111")!.adult).toBe(false);
    expect(one("ccc111")!.vague).toBe(true);
    expect(one("ccc222")).toMatchObject({ vague: false, name: "Test Base Camp Duffel, M", sizes: [] });
  });
});

it("doesn't call it a sale when only another size costs less", () => {
  const long = { ...one("aaa111")!, regularCents: 75000 }, regular = { ...one("aaa111")!, id: "x", regularCents: 70000 };
  expect(mergeRetail([long, regular])).toMatchObject({ regularCents: 75000, saleCents: null });
});

it("says whose it is when only the listing's own field does", () => {
  const bare = { title: "Test Ridge Down Jacket" };
  expect(one("aaa111", bare)!.name).toBe("Men's Test Ridge Down Jacket");
  expect(one("aaa111", { ...bare, gender: null })!.name).toBe("Test Ridge Down Jacket");
  expect(one("aaa111", { title: "Unisex Test Jacket" })!.name).toBe("Unisex Test Jacket");
  expect(one("ccc222", { gender: "male" })!.name).toBe("Test Base Camp Duffel, M");
});

it("won't stock clothes that can't be ordered by size", () => {
  expect(one("aaa111", { variants: { options: [], selected: [] } })!.vague).toBe(true);
  expect(one("aaa111", { title: "Test Beanie", variants: { options: [], selected: [] } })).toMatchObject({ vague: false, categories: ["accessories", "skiing", "snowboarding"] });
});

it("says a size one way, and drops what isn't one", () => {
  const right = { "US 7 (EU 37)": "7", "US W 5 / M 3.5 (UK 2.5, EU 36.5)": "W 5 / M 3.5", "US M 3 (UK 2, EU 33.5)": "3", "X-Small (Long)": "XS Long", "3X-Large (Short)": "3XL Short", "2XL": "XXL", XXXL: "3XL", SM: "S", LNG: "Long", REGULAR: "Regular", "S/M": "S/M", "10.5": "10.5", "3X": "3X", "XS Tall": "XS Tall" };
  for (const [raw, label] of Object.entries(right)) expect(sizeLabel(raw)).toBe(label);
  for (const junk of ["Turquoise", "SS", "XLXL", "2X3X", "Big", "Plus", "Standard", "One Size", "OS", "Bold Blue/TNF Black, XL", "Color:TNF Black, Size:2XLarge", ""]) expect(sizeLabel(junk)).toBeNull();
  expect(["L", "XS Long", "Tall", "XS", "3XL", "XS Short", "XXL"].sort(compareSizes)).toEqual(["XS Short", "XS", "XS Long", "L", "XXL", "3XL", "Tall"]);
});

it("names the one color a listing comes in, and shows each color's own photos", () => {
  const inColor = (id: string, label: string) => ({ ...one("aaa111", { variants: { options: [{ name: "Size", values: [{ label: "M", exists: true, available: "InStock" }] }], selected: [{ name: "Color", label }] } })!, id });
  const black = inColor("b1", "TNF Black"), moss = inColor("b2", "Moss");
  expect(black).toMatchObject({ colors: ["TNF Black"], sizes: [{ size: "M", availability: "AVAILABLE" }] });
  expect(black.images[0].alt).toMatch(/ in TNF Black$/);
  const both = mergeRetail([black, moss])!;
  expect(both.colors).toEqual(["TNF Black", "Moss"]);
  expect(both.images.some((i) => i.alt.endsWith(" in Moss"))).toBe(true);
  expect(mergeRetail([black, one("aaa111", { variants: { options: [{ name: "Size", values: [{ label: "M", exists: true, available: "InStock" }] }], selected: [] } })!])!.colors).toEqual([]);
});

it("gathers colors to filter by", () => {
  const of = { "TNF Black": "Black", "Agave Green/Asphalt Grey": "Green", "Stone Gray": "Grey", "Rose Gold": "Yellow", "Summit Navy/TNF Black": "Blue", "New Taupe Green": "Green", "White Dune": "Brown", Moss: "Green", Zebra: "Other" };
  for (const [label, family] of Object.entries(of)) expect(colorFamily(label)).toBe(family);
});

it("knows one item by any of its titles", () => {
  const names = ["The North Face Mens Cirque Down Jacket", "Men’s Cirque Down Jacket | The North Face", "The North Face® Cirque Down Jacket - Men's", "Cirque Men's Down Jacket"].map(retailName);
  expect(new Set(names)).toEqual(new Set(["Men's Cirque Down Jacket"]));
  expect(retailKey("Men's GORE-TEX Dawn Jacket")).toBe(retailKey("Men's Dawn Gore-Tex Jacket"));
  expect(retailKey("Women's 1996 Nuptse Down Jacket")).toBe(retailKey("Women's 1996 Nuptse Jackets"));
  expect(retailKey("Wander Joggers 2.0")).not.toBe(retailKey("Wander Joggers"));
  expect(retailKey("Men's Ridge 2 Jacket")).not.toBe(retailKey("Men's Ridge 3 Jacket"));
});

it("makes one item of its listings, and quotes the higher regular price when they disagree", () => {
  const a = one("aaa111")!, b = one("aaa222")!;
  expect(mergeRetail([a, b])).toMatchObject({ ids: ["aaa111", "aaa222"], regularCents: 30000, saleCents: 24000, inStock: true, sizes: [{ size: "S" }, { size: "M", availability: "AVAILABLE" }, { size: "L" }] });
  expect(mergeRetail([a, { ...b, regularCents: 32000 }])!.regularCents).toBe(32000);
  expect(mergeRetail([{ ...a, inStock: false }])).toMatchObject({ inStock: false, sizes: [{ availability: "UNAVAILABLE" }, { availability: "UNAVAILABLE" }, { availability: "UNAVAILABLE" }] });
  expect(mergeRetail([])).toBeNull();
});

it("shelves things by their names", () => {
  expect(categoriesFor("Vantage MIPS Ski Helmet")).toEqual(["equipment", "skiing", "snowboarding"]);
  expect(categoriesFor("Women's Trail Boot")).toEqual(["footwear", "hiking"]);
  expect(categoriesFor("Mystery Thing")).toEqual([]);
});

it("asks for nothing but gear", () => {
  expect(new Set(SEARCHES).size).toBe(SEARCHES.length);
  for (const s of SEARCHES) expect(s).toMatch(/^The North Face [\w' -]+ thenorthface\.com$/);
});
