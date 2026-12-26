import { describe, expect, it } from "vitest";
import { colorFamily, compareSizes } from "@/lib/catalog";
import { anySize, categoriesFor, firstSearches, makerKey, mergeRetail, ownStore, readRetail, retailKey, retailName, SEARCHES, searchesFor, sizeLabel, storeOffer } from "@/lib/retail";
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
  const names = ["The North Face Mens Cirque Down Jacket", "Men’s Cirque Down Jacket | The North Face", "The North Face® Cirque Down Jacket - Men's", "Cirque Men's Down Jacket"].map((t) => retailName(t));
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

describe("any other brand's listing", () => {
  const maker = { name: "Pine Ridge Gear" };
  const at = (domain: string, price: number, was: number | null = null, o: object = {}) => offer({ domain, price: { price, compare_at_price: was, currency: "USD" }, ...o })[0];
  const prices = (...offers: object[]) => { const o = storeOffer({ offers }, maker); return o && [o.regularCents, o.nowCents, o.store]; };

  it("takes the regular price stores agree on, and the lowest one going today", () => {
    expect(prices(at("rei.com", 200), at("backcountry.com", 150, 200))).toEqual([20000, 15000, "backcountry.com"]);
    // A lone higher price isn't believed over two that agree.
    expect(prices(at("scheels.com", 260), at("rei.com", 200), at("evo.com", 199.95))).toEqual([20000, 20000, "rei.com"]);
    // With nobody agreeing, the maker's own word counts.
    expect(prices(at("pineridge.com", 180), at("rei.com", 200))?.[0]).toBe(18000);
  });
  it("doesn't take an outlet's price for the regular one, or a guess", () => {
    expect(prices(at("steepandcheap.com", 90))).toBeNull();
    expect(prices(at("rei.com", 137.83))?.[0]).toBeNull();
    expect(prices(at("rei.com", 100), at("evo.com", 190))?.[0]).toBeNull();
  });
  it("doesn't pass on a store's slips", () => {
    // $44.95 lost its point, and a model year was read as a price.
    expect(prices(at("campsaver.com", 28, 4495))).toEqual([null, 2800, "campsaver.com"]);
    expect(prices(at("bhphotovideo.com", 13048))?.[0]).toBeNull();
    expect(prices(at("bhphotovideo.com", 5000), at("rei.com", 5000))?.[0]).toBe(500000);
    expect(retailName("Women's Pine Ridge Birdie Skis - - 2026", maker)).toBe("Women's Birdie Skis - 2026");
  });
  it("doesn't take a year for a price", () => {
    expect(storeOffer({ offers: [{ url: "https://x.test/1", domain: "backcountry.com", condition: "new", availability: "InStock", price: { price: 2027, compare_at_price: null, currency: "USD" } }] }, { name: "Open Peak" })).toBeNull();
  });
  it("leaves out another company's goods that carry the name", () => {
    const listed = (maker: string, title: string, brands: string[], ...path: string[]) => readRetail({
      id: "abc123", title, brands: brands.map((name) => ({ name })), images: [], category: { path: path.map((slug) => ({ slug })), slug: path.at(-1) },
      offers: [{ url: "https://x.test/1", domain: "backcountry.com", condition: "new", availability: "InStock", price: { price: 300, compare_at_price: null, currency: "USD" } }],
    }, { name: maker }) !== null;
    expect(listed("Fox Racing", "Santa Cruz Bicycles Blur CC", ["Santa Cruz", "Fox Racing", "SRAM"], "sporting-goods", "bicycles")).toBe(false);
    expect(listed("Fox Racing", "Fox Racing Ranger Jersey", ["Fox Racing", "SRAM"], "clothing")).toBe(true);
    expect(listed("Backcountry Access", "BCA Dozer 1T Avalanche Shovel", ["BCA", "Backcountry Access"], "sporting-goods")).toBe(true);
    expect(listed("ZEISS", "ZEISS Batis 18mm Lens for Sony E", ["ZEISS"], "cameras-optics", "camera-optic-accessories", "camera-lenses")).toBe(false);
    expect(listed("ZEISS", "ZEISS Conquest HD 10x42", ["ZEISS"], "cameras-optics", "optics", "binoculars")).toBe(true);
  });
  it("takes JBL to be the speakers, and only what its own store sells", () => {
    const jbl = (title: string, path: string[], offers: object[], color = "") => readRetail({
      id: "abc123", title, brands: [{ name: "JBL" }], images: [], category: { path: path.map((slug) => ({ slug })), slug: path.at(-1) }, variants: { options: [], selected: color ? [{ name: "Color", label: color }] : [] }, offers,
    }, { name: "JBL" });
    const speakers = ["electronics", "audio", "audio-components", "speakers"], own = at("jbl.com", 99.95, 149.95);
    expect(jbl("Flip 7 Black", speakers, [own], "Black")).toMatchObject({ name: "Flip 7", colors: ["Black"], regularCents: 14995 });
    expect(jbl("JBL Tour One M3", ["electronics", "audio", "audio-components", "headphones-headsets"], [own])).not.toBeNull();
    // A ten-pack from a camera shop, a cinema speaker, a part, and the other JBL's speargun.
    expect(jbl("JBL Flip 7 Portable Waterproof Bluetooth Speaker", speakers, [at("bhphotovideo.com", 899.5, 999.5)])).toBeNull();
    expect(jbl("JBL Flip 7", speakers, [at("jbl.com", 99.95, null, { condition: "refurbished" }), at("bestbuy.com", 119.95)])).toBeNull();
    for (const path of [[...speakers, "subwoofers"], [...speakers, "outdoor-speakers"], ["electronics", "audio", "audio-accessories", "speaker-accessories"], ["sporting-goods", "fishing"]]) expect(jbl("JBL Something 5", path, [own])).toBeNull();
    expect(firstSearches({ name: "JBL" })).toContain("JBL xtreme speaker");
    expect(firstSearches({ name: "JBL" })).not.toContain("JBL kayak paddle");
  });
  it("believes only the brand's own store and known outdoor shops", () => {
    expect(prices(at("some-reseller.shop", 200))).toBeNull();
    expect(prices(at("rei.com", 200, null, { condition: "used" }))).toBeNull();
    for (const [name, domain] of [["Icebreaker", "us.icebreaker.com"], ["Black Diamond", "blackdiamondequipment.com"], ["Pine Ridge Gear", "www.pineridge.com"]]) expect(ownStore(name, domain)).toBe(true);
    for (const [name, domain] of [["Arbor", "arborday.com"], ["Icebreaker", "icebreaker.evil.com"], ["Smith", "smithsonian.com"], ["CAMP USA", "campmor.com"], ["G3", "g3store.com"]]) expect(ownStore(name, domain)).toBe(false);
  });
  it("knows a brand however its name is written", () => {
    expect(makerKey("Fjällräven")).toBe(makerKey("Fjallraven"));
    expect(makerKey("Smith Optics")).toBe(makerKey("SMITH"));
    expect(makerKey("Arbor")).not.toBe(makerKey("Arbor Day"));
  });
  it("reads sizes of every sort, and drops what isn't one", () => {
    const right = { "175cm": "175 cm", "42.0": "42", "EU 37 (US 4)": "4", "MD One Size": "M", "32x30": "32x30" };
    for (const [raw, label] of Object.entries(right)) expect(anySize(raw)).toBe(label);
    for (const junk of ["Black", "Color:Red, Size:L"]) expect(anySize(junk)).toBeNull();
  });
  it("takes a color out of a shoe's name, and leaves what matters", () => {
    const shoe = (title: string) => readRetail({ ...raw[0], title, brands: [{ name: maker.name }], category: { slug: "shoes", path: [] }, offers: [at("rei.com", 100)] }, maker)!;
    expect(shoe("Pine Ridge Harper Slip On - Kiwi")).toMatchObject({ name: "Men's Harper Slip On", colors: ["Kiwi"] });
    expect(shoe("Pine Ridge Harper Boot - Wide").name).toBe("Men's Harper Boot - Wide");
  });
  it("looks for each kind of thing a brand turns out to make", () => {
    const found = [{ category: { title: "Tents", path: [{ slug: "camping-hiking" }] } }, { category: { title: "Hiking Boots", path: [{ slug: "shoes" }] } }, { category: { title: "Tents", path: [] } }, {}];
    expect(searchesFor(maker, found)).toEqual(["Pine Ridge Gear tents", "Pine Ridge Gear men's hiking boots", "Pine Ridge Gear women's hiking boots"]);
    expect(firstSearches(maker)[0]).toBe("Pine Ridge Gear");
  });
});
