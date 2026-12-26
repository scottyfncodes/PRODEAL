import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { productView, readShopQuery, shop } from "@/lib/catalog";
import { connections, liveDetail, programBrands } from "@/lib/connection-status";
import { db } from "@/lib/db";
import { carryOn, syncRetail } from "@/lib/retail-sync";
import raw from "../retail-fixture.json";
import { world } from "./setup";

type Offer = { domain: string; price: number; was?: number };
let listings: Record<string, unknown>[], calls: string[], first: { id: string }, second: { id: string };
/** A made-up listing in the service's own shape. */
const listing = (id: string, brand: string, title: string, offers: Offer[], more: object = {}) => ({
  ...structuredClone(raw[0]), id, title, brands: [{ id: "x", name: brand }], variants: { options: [], selected: [] }, gender: null,
  category: { title: "Tents", slug: "tents", path: [{ slug: "camping-hiking" }, { slug: "tents" }] },
  offers: offers.map((o) => ({ ...structuredClone(raw[0].offers[0]), domain: o.domain, url: `https://buy.trychannel3.com/${id}`, price: { price: o.price, compare_at_price: o.was ?? null, currency: "USD" } })), ...more,
});
const carry = async (name: string, sources: { id: string; bps?: number }[]) => {
  const slug = name.toLowerCase().replace(/ /g, "-");
  const brand = await db.brand.create({ data: { slug, matchKey: slug.replace(/-/g, ""), name } });
  await db.brandOffer.createMany({ data: sources.map((s) => ({ brandId: brand.id, sourceId: s.id, minBps: s.bps ?? null })) });
  return brand;
};

beforeEach(async () => {
  await world(); calls = []; listings = [];
  first = await db.discountSource.create({ data: { slug: "outdoor-prolink", name: "Program One", kind: "DIRECTORY", defaultBps: 3000 } });
  second = await db.discountSource.create({ data: { slug: "expertvoice", name: "Program Two", kind: "DIRECTORY" } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { name, arguments: a } = JSON.parse(String(init.body)).params; calls.push(a.query ?? "ids");
    const products = name === "search_products" ? listings : listings.filter((p) => a.product_ids.includes(p.id));
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { products } } }));
  });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db.$disconnect());

it("fills the shop from the brands a program carries, with the program's usual discount", async () => {
  await carry("Pine Ridge", [first]);
  listings = [listing("tent1", "Pine Ridge", "Pine Ridge Lookout 2 Tent", [{ domain: "rei.com", price: 400 }, { domain: "backcountry.com", price: 300, was: 400 }]), listing("other1", "Other Maker", "Other Maker Tent", [{ domain: "rei.com", price: 100 }])];
  expect(await syncRetail()).toEqual({ checked: 0, added: 1, failed: 0, left: 0 });
  const p = await productView("pine-ridge-lookout-2-tent");
  expect(p).toMatchObject({ name: "Lookout 2 Tent", price: { cents: 28000, msrpCents: 40000, state: "ESTIMATED" }, live: { saleCents: 30000 } });
  expect(JSON.stringify(p)).not.toMatch(/Program One/);
  // Every kind of thing found gets a look of its own.
  expect(calls).toContain("Pine Ridge tents");
  // Nothing more is asked until it's due again.
  calls = []; expect(await syncRetail()).toEqual({ checked: 0, added: 0, failed: 0, left: 0 }); expect(calls).toEqual([]);
});

it("compares every program and shows the best price", async () => {
  await carry("Pine Ridge", [first, { ...second, bps: 4500 }]);
  listings = [listing("tent1", "Pine Ridge", "Pine Ridge Lookout 2 Tent", [{ domain: "rei.com", price: 400 }])];
  await syncRetail();
  const price = async () => (await productView("pine-ridge-lookout-2-tent"))!.price.cents;
  expect(await db.product.count({ where: { retailIds: { isEmpty: false } } })).toBe(1);
  expect(await price()).toBe(22000);
  await db.brandOffer.updateMany({ where: { sourceId: second.id }, data: { active: false } });
  expect(await price()).toBe(28000);
});

it("keeps a program with no known discount at the retail price", async () => {
  await carry("Pine Ridge", [second]);
  listings = [listing("tent1", "Pine Ridge", "Pine Ridge Lookout 2 Tent", [{ domain: "rei.com", price: 400 }])];
  await syncRetail();
  expect(await productView("pine-ridge-lookout-2-tent")).toMatchObject({ price: { cents: null, msrpCents: 40000 } });
});

it("takes a brand out of the shop when no program carries it, and brings it back", async () => {
  await carry("Pine Ridge", [first]);
  listings = [listing("tent1", "Pine Ridge", "Pine Ridge Lookout 2 Tent", [{ domain: "rei.com", price: 400 }])];
  await syncRetail();
  const seen = async () => (await shop(readShopQuery({}))).cards.some((c) => c.name === "Lookout 2 Tent");
  expect(await seen()).toBe(true);
  await db.brandOffer.updateMany({ where: { sourceId: first.id }, data: { active: false } });
  expect(await seen()).toBe(false); expect(await productView("pine-ridge-lookout-2-tent")).toBeNull();
  await db.brandOffer.updateMany({ where: { sourceId: first.id }, data: { active: true } });
  expect(await seen()).toBe(true);
});

it("says which brands have no reliable listings, and makes nothing up for them", async () => {
  await carry("Quiet Maker", [first]); await carry("Pine Ridge", [first]);
  listings = [listing("tent1", "Pine Ridge", "Pine Ridge Lookout 2 Tent", [{ domain: "rei.com", price: 400 }]), listing("quiet1", "Quiet Maker", "Quiet Maker Lamp", [{ domain: "some-reseller.shop", price: 20 }])];
  await syncRetail();
  const brands = await programBrands(first.id);
  expect(brands.map((b) => [b.name, b.items, b.catalogSkipped, b.catalogAt !== null])).toEqual([["Pine Ridge", 1, 0, true], ["Quiet Maker", 0, 1, true]]);
  expect((await connections()).find((c) => c.provider.slug === "outdoor-prolink")).toMatchObject({ brands: 2, items: 1, waiting: 0 });
  expect(await liveDetail(first.id)).toEqual({ inStock: 1, soldOut: 0 });
});

it("stops when its time is up and carries on from there next time", async () => {
  for (const name of ["Aa Maker", "Bb Maker"]) await carry(name, [first]);
  expect(await syncRetail({ forMs: 0 })).toMatchObject({ added: 0, left: 2 });
  expect((await connections()).find((c) => c.provider.slug === "outdoor-prolink")).toMatchObject({ waiting: 2, checkedAt: null });
  expect(await syncRetail()).toMatchObject({ left: 0 });
});

it("starts on new brands when someone visits, once at a time", async () => {
  expect(await carryOn()).toBeNull();
  await carry("Aa Maker", [first]);
  const both = await Promise.all([carryOn(), carryOn()]);
  expect(both.some((r) => r?.left === 0)).toBe(true);
  expect(calls.filter((q) => q === "Aa Maker")).toHaveLength(1);
  // A round is under way, so a newly added brand waits.
  await carry("Bb Maker", [first]);
  expect(await carryOn()).toBeNull();
  await db.brand.updateMany({ data: { catalogTriedAt: new Date(Date.now() - 2 * 60_000) } });
  await db.brand.updateMany({ where: { name: "Bb Maker" }, data: { catalogTriedAt: null } });
  expect(await carryOn()).toMatchObject({ left: 0 });
});

it("refreshes only the program asked for", async () => {
  await carry("Aa Maker", [first]); await carry("Bb Maker", [second]);
  await syncRetail({ sourceId: second.id });
  expect(calls.some((q) => q.startsWith("Bb Maker"))).toBe(true);
  expect(calls.some((q) => q.startsWith("Aa Maker"))).toBe(false);
});

it("mixes brands on the first page instead of showing one after another", async () => {
  await carry("Aa Maker", [first]); await carry("Bb Maker", [first]);
  listings = ["Aa Maker", "Bb Maker"].flatMap((b, n) => ["Lookout", "Summit", "Meadow"].map((t, i) => listing(`item${n}${i}`, b, `${b} ${t} Tent`, [{ domain: "rei.com", price: 100 + i }])));
  await syncRetail();
  const { cards } = await shop(readShopQuery({})), makers = cards.map((c) => c.brand.name).filter((b) => b.endsWith("Maker"));
  expect(makers).toHaveLength(6);
  for (const pair of [0, 2, 4]) expect(new Set(makers.slice(pair, pair + 2)).size).toBe(2);
});
