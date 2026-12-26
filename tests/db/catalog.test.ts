import { afterAll, beforeEach, expect, it } from "vitest";
import { brandDirectory, readShopQuery, shop, wishlistOf } from "@/lib/catalog";
import { db } from "@/lib/db";
import { applyBrands, applyProducts } from "@/lib/import-apply";
import { parseImport } from "@/lib/import-parse";
import { allow } from "@/lib/rate-limit";
import { loadSamples, removeSamples } from "@/lib/sample-catalog";
import { world } from "./setup";

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => { w = await world(); });
afterAll(() => db.$disconnect());
const search = (p: Record<string, string | string[]>) => shop(readShopQuery(p));

it("imports overlapping lists as one brand with each program's own terms", async () => {
  const second = await db.discountSource.create({ data: { slug: "q", name: "Second", kind: "DIRECTORY", defaultBps: 4000 } });
  await applyBrands(parseImport("brand,discount\nTall Pine,30\nBrand,50", "brands").brands, w.source.id);
  expect(await applyBrands(parseImport("TALL PINE Co.\nNew One", "brands").brands, second.id)).toEqual({ created: 1, updated: 0 });
  const pine = await db.brand.findMany({ where: { matchKey: "tallpine" }, include: { offers: true } });
  expect(pine).toHaveLength(1);
  expect(pine[0].offers).toHaveLength(2);
  // A bare name in a later list says the brand is still there. It doesn't wipe the rate.
  await applyBrands(parseImport("Tall Pine", "brands").brands, w.source.id);
  expect(await db.brandOffer.findFirst({ where: { brandId: pine[0].id, sourceId: w.source.id } })).toMatchObject({ minBps: 3000 });
  expect((await brandDirectory()).find((b) => b.name === "Tall Pine")?.bps).toBe(4000);
});

it("updates a product on re-import and keeps its photos", async () => {
  const rows = (price: string) => parseImport(`brand,name,msrp,price,id,categories,confirmed\nBrand,Hat,50,${price},sku1,Skiing|Accessories,yes`, "products").products;
  expect(await applyProducts(rows("30"), w.source.id, true)).toEqual({ created: 1, updated: 0 });
  const hat = await db.product.findUniqueOrThrow({ where: { externalId: "sku1" } });
  await db.productImage.create({ data: { productId: hat.id, url: "/media/x" } });
  expect(await applyProducts(rows("25"), w.source.id, true)).toEqual({ created: 0, updated: 1 });
  expect((await search({ q: "hat" })).cards).toMatchObject([{ image: { url: "/media/x" }, price: { cents: 2500, state: "CONFIRMED" } }]);
});

it("narrows across kinds, widens within one, and never shows what's hidden", async () => {
  await loadSamples(db);
  const names = async (p: Record<string, string | string[]>) => (await search(p)).cards.map((c) => c.name).sort();
  expect(await names({ category: ["hiking", "footwear"] })).toEqual(["Lakeside Snow Boot", "Ridgeline Leather Boot"]);
  expect((await search({ category: ["skiing", "camping"] })).total).toBe(6);
  expect((await search({ savings: "40", confirmed: "1" })).cards.every((c) => c.price.savingsBps >= 4000 && c.price.state === "CONFIRMED")).toBe(true);
  expect((await search({ size: "13" })).total).toBe(1);
  await db.brand.updateMany({ where: { name: "Sample Trail" }, data: { hidden: true } });
  expect(await names({ category: ["footwear"] })).toEqual([]);
  expect((await search({ page: "-4", sort: "nope", price: "x" })).total).toBeGreaterThan(0);
});

it("takes the samples out without touching real gear", async () => {
  await loadSamples(db);
  expect(await removeSamples(db)).toBe(13);
  expect(await db.product.findMany({ select: { slug: true }, orderBy: { slug: "asc" } })).toEqual([{ slug: "coat" }, { slug: "cup" }]);
  expect(await db.brand.count({ where: { isSample: true } })).toBe(0);
});

it("reports a price change only between two confirmed prices", async () => {
  await db.wishlistItem.createMany({ data: [{ userId: w.walt.id, productId: w.coat.id, savedCents: 14000, savedConfirmed: true }] });
  expect(await wishlistOf(w.walt.id)).toMatchObject([{ changedCents: -2000 }]);
  await db.discountSource.update({ where: { id: w.source.id }, data: { recipientPolicy: "UNREVIEWED" } });
  expect(await wishlistOf(w.walt.id)).toMatchObject([{ changedCents: 0, card: { price: { state: "ESTIMATED" } } }]);
});

it("counts tries even when they arrive together", async () => {
  const tries = await Promise.all(Array.from({ length: 12 }, () => allow("k", 5, 60_000)));
  expect(tries.filter(Boolean)).toHaveLength(5);
});
