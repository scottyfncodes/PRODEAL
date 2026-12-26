import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/categories";
import { KINDS } from "@/lib/kinds";
import { indexBrands, kindSlug, kindsIn, making, readKeywords, search } from "@/lib/search";

const brand = (name: string, categories: string, keywords: string) => ({ name, categories: categories.split(" "), keywords: readKeywords(keywords) });
// Made up, in the order the directory lists them.
const brands = [
  brand("Alder & Oak", "camping hiking", "tents, sleeping bags, backpacks, camp chairs"),
  brand("Bootleg Snowboards", "snow", "snowboards, snowboard bindings"),
  brand("Cairn", "footwear hiking", "hiking boots, trail running shoes"),
  brand("Fjordheim", "snow apparel", "skiwear, snow gloves, rain jackets"),
  brand("Halyard", "water", "paddleboards, dry bags"),
  brand("Kestrel Optics", "hunting", "binoculars, rifle scopes"),
  brand("Longspoke", "cycling", "bike helmets, bike gloves, bicycle bells"),
  brand("North Ridge", "travel apparel", "backpacks, rain jackets, duffels"),
  brand("Peak Nine Skis", "snow", "skis"),
  brand("Sagebrush Boot Co", "footwear", "work boots, western boots"),
  brand("Supertread", "footwear", "insoles"),
  brand("Tarn", "snow", ""),
];
const index = indexBrands(brands), find = (q: string) => search(index, q).map((b) => b.name);

describe("finding a brand by what it makes", () => {
  it("knows other words for the same thing, one or many, spaced or not", () => {
    for (const q of ["backpacks", "backpack", "Hiking packs", "rucksacks", "RUCKSACK", "back packs", "day-pack", "knapsack"]) expect(find(q), q).toEqual(["North Ridge", "Alder & Oak"]);
  });
  it("puts whoever is best known for it first", () => expect(find("rain jacket")).toEqual(["North Ridge", "Fjordheim"]));
  it("reads a sentence", () => {
    expect(find("what brands make good hiking boots?")).toEqual(["Cairn"]);
    expect(find("something to sleep in when I go camping")).toEqual(["Alder & Oak"]);
    expect(find("a gift for my dad who loves to ski")[0]).toBe("Peak Nine Skis");
  });
  it("counts a thing as the wider kind, never the other way round", () => {
    expect(find("boots").sort()).toEqual(["Cairn", "Sagebrush Boot Co"]);
    expect(find("western boots")).toEqual(["Sagebrush Boot Co"]);
  });
  it("knows what a word is for from the one after it", () => {
    expect(find("ski gloves")).toEqual(["Fjordheim"]);
    expect(find("bike gloves")).toEqual(["Longspoke"]);
    expect(find("snowboard jacket")).toEqual(["Fjordheim"]);
  });
  it("finds an activity, and falls back on the category for a brand with no words yet", () => {
    expect(find("skiing")).toEqual(["Peak Nine Skis", "Fjordheim", "Tarn"]);
    expect(find("snowboarding")).toEqual(["Bootleg Snowboards", "Fjordheim", "Tarn"]);
  });
  it("keeps up while someone is still typing, and forgives a slip", () => {
    expect(find("backp")).toEqual(["North Ridge", "Alder & Oak"]);
    expect(find("sleeping b")).toEqual(["Alder & Oak"]);
    expect(find("binoculers")).toEqual(["Kestrel Optics"]);
    expect(find("sleping bags")).toEqual(["Alder & Oak"]);
  });
  it("finds words the vocabulary doesn't have, as the owner typed them", () => expect(find("bicycle bell")).toEqual(["Longspoke"]));
  it("lets a describing word pass when there's a thing to find", () => expect(find("women's waterproof hiking boots")).toEqual(["Cairn"]));
  it("doesn't let a kind of gear be the start of a name", () => {
    expect(find("sup")).toEqual(["Halyard"]);
    expect(find("super")).toEqual(["Supertread"]);
  });
});

describe("finding a brand by name", () => {
  it("still works however it's typed", () => {
    for (const q of ["north ridge", "NorthRidge", "north-ridge", "north"]) expect(find(q), q).toEqual(["North Ridge"]);
    expect(find("fjord")).toEqual(["Fjordheim"]);
  });
  it("goes with a thing", () => expect(find("north ridge backpack")).toEqual(["North Ridge"]));
  it("shows the brand that was named, even for something it doesn't make", () => expect(find("cairn tents")).toEqual(["Cairn"]));
  it("never passes one brand off as another", () => {
    expect(find("north lite")).toEqual([]);
    expect(find("zzzz")).toEqual([]);
  });
  it("shows who does make it when the brand isn't here", () => expect(find("someothername tents")).toEqual(["Alder & Oak"]));
  it("shows everything, in order, for nothing", () => expect(find("  ")).toEqual(brands.map((b) => b.name)));
});

describe("browsing", () => {
  it("offers only what more than one brand in the category makes", () => {
    expect(kindsIn(index, "footwear").map((k) => k.name)).toContain("Boots");
    expect(kindsIn(index, "hunting")).toEqual([]);
  });
  it("shows who makes a kind, best known first", () => {
    expect(making(index, "backpacks").map((b) => b.name)).toEqual(["North Ridge", "Alder & Oak"]);
    expect(making(index, "made-up")).toEqual([]);
  });
});

describe("the vocabulary", () => {
  it("only points at kinds and categories that exist, each with its own name", () => {
    const names = new Set(KINDS.map((k) => k.name)), slugs = new Set<string>(CATEGORIES.map((c) => c.slug));
    expect(names.size).toBe(KINDS.length);
    expect(new Set(KINDS.map(kindSlug)).size).toBe(KINDS.length);
    for (const k of KINDS) {
      for (const u of k.under ?? []) expect(names.has(u), `${k.name} is under ${u}`).toBe(true);
      for (const c of k.in) expect(slugs.has(c), `${k.name} is in ${c}`).toBe(true);
      expect(k.name.includes(","), k.name).toBe(false);
    }
  });
  it("finds every kind by its own name", () => {
    for (const k of KINDS) expect(search(indexBrands([brand("Tarn", "snow", k.name)]), k.name).length, k.name).toBe(1);
  });
});

describe("what the owner types", () => {
  it("is split on commas and lines, tidied, and never said twice", () => expect(readKeywords(" Backpacks,  camp   chairs\nbackpack; ,tents,")).toEqual(["Backpacks", "camp chairs", "tents"]));
  it("has an end", () => expect(readKeywords(Array.from({ length: 80 }, (_, i) => `word${i}x`).join(",")).length).toBe(30));
});
