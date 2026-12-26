import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { productView, readShopQuery, shop } from "@/lib/catalog";
import { db } from "@/lib/db";
import { findPhotos, freshen, sameItem, storePage, syncRetail } from "@/lib/retail-sync";
import raw from "../retail-fixture.json";
import { world } from "./setup";

type Raw = (typeof raw)[number];
let catalog: Raw[], calls: { name: string; arguments: { query?: string; product_ids?: string[] } }[], down = false;
const copy = () => structuredClone(raw), aged = (hours: number) => db.product.updateMany({ where: { retailIds: { isEmpty: false } }, data: { retailAt: new Date(Date.now() - hours * 36e5), retailTriedAt: null } });

beforeEach(async () => {
  await world();
  await db.discountSource.create({ data: { slug: "the-north-face", name: "The North Face", kind: "BRAND", defaultBps: 5000 } });
  catalog = copy(); calls = []; down = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { params } = JSON.parse(String(init.body)); calls.push(params);
    if (down) throw new Error("down");
    const products = params.name === "search_products" ? catalog : catalog.filter((p) => params.arguments.product_ids.includes(p.id));
    return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { products } } })}\n\n`);
  });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db.$disconnect());
const names = async () => (await db.product.findMany({ where: { retailIds: { isEmpty: false } }, orderBy: { name: "asc" } })).map((p) => p.name);
const jacket = "the-north-face-mens-test-ridge-down-jacket";

it("stocks the shop from the store, at half of the regular price, as an estimate", async () => {
  expect(await syncRetail()).toEqual({ checked: 0, added: 3, failed: 0, left: 0 });
  // Left out: a sale with no regular price, a duffel of no stated size, kids' things, another shop's offer.
  expect(await names()).toEqual(["Men's Test Ridge Down Jacket", "Test Base Camp Duffel, M", "Women's Test Trail Shoes"]);
  const p = await productView(jacket);
  expect(p).toMatchObject({ price: { cents: 15000, msrpCents: 30000, state: "ESTIMATED" }, live: { saleCents: 24000 }, availability: "AVAILABLE" });
  expect(p!.images).toHaveLength(2);
  expect((await db.brand.findUniqueOrThrow({ where: { slug: "the-north-face" } })).catalogAt).not.toBeNull();
  expect(await syncRetail()).toMatchObject({ added: 0, checked: 0 });
});

it("follows the store's price and stock, and leaves the owner's words alone", async () => {
  await syncRetail();
  await db.product.update({ where: { slug: jacket }, data: { name: "His favorite jacket", description: "Mine" } });
  for (const p of catalog.filter((p) => p.id.startsWith("aaa"))) { p.offers[0].price = { price: 320, compare_at_price: null, currency: "USD" } as never; p.variants.options[0].values[0].available = "OutOfStock"; }
  expect(await freshen({ slug: jacket })).toEqual({ checked: 0, failed: 0 });
  await aged(2);
  expect(await freshen({ slug: jacket })).toEqual({ checked: 1, failed: 0 });
  expect(await productView(jacket)).toMatchObject({ name: "His favorite jacket", description: "Mine", price: { cents: 16000 }, live: { saleCents: null }, variants: [{ size: "S", available: false }, { size: "M", available: true }, { size: "L", available: true }] });
});

it("shows what's gone from the store as unavailable, and never deletes it", async () => {
  await syncRetail(); await aged(2);
  catalog = catalog.filter((p) => !p.id.startsWith("aaa"));
  await freshen({});
  expect(await productView(jacket)).toMatchObject({ available: false, availability: "UNAVAILABLE", price: { cents: 15000 } });
});

it("keeps the last look when the service is down, and doesn't hammer it", async () => {
  await syncRetail(); await aged(5);
  down = true; calls = [];
  expect(await freshen({})).toEqual({ checked: 0, failed: 1 });
  expect(await freshen({})).toEqual({ checked: 0, failed: 0 });
  expect(calls).toHaveLength(1);
  const p = await productView(jacket);
  expect(p).toMatchObject({ availability: "AVAILABLE", price: { cents: 15000 } });
  expect(Date.now() - p!.live!.at.getTime()).toBeGreaterThan(4 * 36e5);
  await db.brand.updateMany({ data: { catalogAt: null, catalogTriedAt: null } });
  expect(await syncRetail()).toMatchObject({ added: 0, failed: 1 });
  expect((await db.brand.findUniqueOrThrow({ where: { slug: "the-north-face" } })).catalogAt).toBeNull();
});

it("asks once when two people open the same item", async () => {
  await syncRetail(); await aged(2); calls = [];
  await Promise.all([freshen({ slug: jacket }), freshen({ slug: jacket })]);
  expect(calls).toHaveLength(1);
});

it("never takes over an item the owner entered, or brings back one they put away", async () => {
  const brand = await db.brand.create({ data: { slug: "the-north-face", matchKey: "northface", name: "The North Face" } });
  await db.product.create({ data: { slug: "mine", name: "Men's Test Ridge Down Jacket", brandId: brand.id, msrpCents: 100, status: "ACTIVE" } });
  await syncRetail();
  expect(await names()).toEqual(["Test Base Camp Duffel, M", "Women's Test Trail Shoes"]);
  await db.product.updateMany({ where: { name: "Women's Test Trail Shoes" }, data: { status: "ARCHIVED" } });
  expect((await syncRetail()).added).toBe(0);
  expect(await db.product.findFirst({ where: { name: "Women's Test Trail Shoes" } })).toMatchObject({ status: "ARCHIVED" });
});

it("does nothing while the program is off", async () => {
  await db.discountSource.updateMany({ data: { active: false } });
  expect(await syncRetail()).toEqual({ checked: 0, added: 0, failed: 0, left: 0 });
  expect(calls).toHaveLength(0);
});

it("sends nobody's details, only what to look for", async () => {
  await syncRetail(); await aged(2); await freshen({});
  expect(new Set(calls.map((c) => c.name))).toEqual(new Set(["search_products", "get_products"]));
  expect(JSON.stringify(calls)).not.toMatch(/@|olive|walt|Secret Program/i);
});

it("narrows the shop to men's or women's, keeping what suits both", async () => {
  await syncRetail();
  const of = async (fit: string) => (await shop(readShopQuery({ fit, brand: "the-north-face" }))).cards.map((c) => c.name).sort();
  expect(await of("men")).toEqual(["Men's Test Ridge Down Jacket", "Test Base Camp Duffel, M"]);
  expect(await of("women")).toEqual(["Test Base Camp Duffel, M", "Women's Test Trail Shoes"]);
  expect((await of("anything")).length).toBe(3);
});

it("opens only the store's own page", async () => {
  await syncRetail();
  const { id } = await db.product.findUniqueOrThrow({ where: { slug: jacket } });
  expect(await storePage(id)).toBe("https://buy.trychannel3.com/aaa111");
  for (const p of catalog) p.offers[0].url = "https://evil.example/trychannel3.com";
  expect(await storePage(id)).toBeNull();
});

it("borrows a photo only for the very same item, and never its price", async () => {
  const brand = await db.brand.create({ data: { slug: "acme", matchKey: "acme", name: "Acme" } });
  const add = (name: string) => db.product.create({ data: { slug: name, name, brandId: brand.id, msrpCents: 100, status: "ACTIVE" } });
  await add("Vapor Glove"); await add("Vapor Glove Pro");
  catalog = [{ ...copy()[0], title: "Acme Vapor Glove, Black", brands: [{ id: "a", name: "ACME" }] }];
  expect(await findPhotos({ brandId: brand.id })).toBe(1);
  expect(await db.product.findUniqueOrThrow({ where: { slug: "Vapor Glove" }, include: { images: true } })).toMatchObject({ msrpCents: 100, availability: "UNKNOWN", images: [{ url: "https://cdn.trychannel3.com/aaa111.webp" }, {}] });
  expect(sameItem("Vapor Glove", "Acme", "Acme Women's Vapor Glove")).toBe(false);
  expect(sameItem("Vapor Glove", "Acme", "Acme Vapor Glove 6")).toBe(false);
  expect(sameItem("Glove", "Acme", "Acme Glove")).toBe(false);
});
