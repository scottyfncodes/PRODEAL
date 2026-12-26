import { afterAll, beforeEach, expect, it } from "vitest";
import { brandDirectory, brandView, cartOf, productView, readShopQuery, shop } from "@/lib/catalog";
import { connectionDetail, connections, dueByProgram } from "@/lib/connection-status";
import { db } from "@/lib/db";
import { applyBrands, applyProducts } from "@/lib/import-apply";
import { parseImport } from "@/lib/import-parse";
import { confirmOrder, orderInclude, placeOrder, setStatus } from "@/lib/orders";
import { world } from "./setup";

let w: Awaited<ReturnType<typeof world>>;
let ev: { id: string };
const DAY = 864e5, ago = (days: number) => new Date(Date.now() - days * DAY);
beforeEach(async () => {
  w = await world();
  ev = await db.discountSource.create({ data: { slug: "expertvoice", name: "ExpertVoice", kind: "DIRECTORY", recipientPolicy: "GIFTABLE_ONLY" } });
});
afterAll(() => db.$disconnect());
const products = (text: string, publish = true) => applyProducts(parseImport(text, "products").products, ev.id, publish);
const sees = async () => JSON.stringify([await shop(readShopQuery({})), await brandDirectory()]);

it("puts only what's giftable in the shop, and sends no trace of the rest", async () => {
  await products("brand,name,msrp,price,confirmed,giftable\nQuiet Peak,Secret Shell,400,211,yes,no\nLoud Peak,Gift Shell,400,233,yes,yes");
  const view = await sees();
  expect(view).toContain("Gift Shell");
  expect(view).toContain("23300");
  expect(view).not.toMatch(/Secret Shell|Quiet Peak|21100|ExpertVoice/);
  expect(await brandView("quiet-peak")).toBeNull();
  // The search box and the filter chips look brands up by name and by address.
  expect(await brandDirectory({ OR: [{ name: { contains: "quiet", mode: "insensitive" } }, { slug: "quiet-peak" }] })).toEqual([]);
});

it("never shows a personal price on an item the shop already carries", async () => {
  await db.productOffer.create({ data: { productId: w.coat.id, sourceId: ev.id, priceCents: 7777, confidence: "CONFIRMED", url: "https://www.expertvoice.com/product/9" } });
  expect(await productView("coat")).toMatchObject({ price: { cents: 12000 } });
  expect(JSON.stringify([await productView("coat"), await sees()])).not.toMatch(/7777|expertvoice/i);
});

it("lets a list of eligible brands in without telling shoppers about them", async () => {
  await applyBrands(parseImport("brand,discount\nHush Gear,55\nBrand,50", "brands").brands, ev.id);
  expect((await brandDirectory()).map((b) => b.name)).toEqual(["Brand"]);
  await db.brandOffer.updateMany({ where: { sourceId: ev.id, brand: { name: "Hush Gear" } }, data: { giftBps: 3000, giftUntil: new Date(Date.now() + DAY) } });
  expect((await brandDirectory()).find((b) => b.name === "Hush Gear")?.bps).toBe(3000);
});

it("asks for another look when a mark, a price or an end date gets old", async () => {
  await products("brand,name,msrp,price,confirmed,giftable\nA,One,100,50,yes,yes\nA,Two,100,50,yes,yes\nA,Three,100,50,yes,no");
  expect(await dueByProgram()).toEqual([]);
  await db.productOffer.updateMany({ where: { product: { name: "One" } }, data: { giftSeenAt: ago(15), lastVerifiedAt: ago(15) } });
  await db.productOffer.updateMany({ where: { product: { name: "Three" } }, data: { expiresAt: ago(1) } });
  expect(await dueByProgram()).toMatchObject([{ slug: "expertvoice", items: 2 }]);
  expect((await connectionDetail(ev.id)).items.map((i) => [i.product.name, i.due, i.giftable])).toEqual([["One", true, false], ["Three", true, false], ["Two", false, true]]);
  expect((await connections()).map((c) => [c.provider.slug, c.source !== null, c.due])).toEqual([["expertvoice", true, 2], ["outdoor-prolink", false, 0], ["pursuit-prolink", false, 0], ["the-north-face", false, 0]]);
  // The stale one falls back to retail in the shop.
  expect(await productView("a-one")).toMatchObject({ price: { cents: null } });
});

it("keeps categories, colors and its own id through a price update", async () => {
  await products("brand,name,msrp,price,id,colors,categories,giftable\nA,Hat,50,30,sku1,Moss,Skiing,yes");
  await db.productOffer.updateMany({ where: { product: { name: "Hat" } }, data: { expiresAt: ago(1) } });
  await products("brand,name,msrp,price\nA,Hat,50,25");
  const hat = await db.product.findUniqueOrThrow({ where: { externalId: "sku1" }, include: { offers: true } });
  expect(hat.searchText).toBe("a hat skiing moss");
  expect(hat.offers).toMatchObject([{ priceCents: 2500, expiresAt: null, giftSeenAt: expect.any(Date) }]);
});

it("won't let an order use a price that isn't giftable on the day", async () => {
  await db.productOffer.create({ data: { productId: w.coat.id, sourceId: ev.id, priceCents: 9000, confidence: "CONFIRMED", giftSeenAt: new Date() } });
  await db.cartItem.create({ data: { userId: w.walt.id, productId: w.coat.id, size: "M", quantity: 1 } });
  expect(await cartOf(w.walt.id)).toMatchObject([{ card: { price: { cents: 9000, state: "CONFIRMED" } } }]);
  const n = await placeOrder(w.walt.id, "checkout-key-0000009", "");
  const order = await db.order.findUniqueOrThrow({ where: { number: n }, include: orderInclude });
  expect(order.items[0].buyWith).toBe(ev.id);
  const confirm = () => confirmOrder(n, { items: order.items.map((i) => ({ id: i.id, quantity: 1, removed: false, finalCents: 9000, costCents: null, buyWith: i.buyWith })), shippingCents: 0, taxCents: 0, message: "", requestPayment: true });
  const mark = (giftSeenAt: Date | null) => db.productOffer.updateMany({ where: { sourceId: ev.id }, data: { giftSeenAt } });
  await mark(null);
  await expect(confirm()).rejects.toThrow("marks as giftable");
  await mark(new Date());
  await confirm();
  await mark(ago(20));
  await expect(setStatus(n, "ORDERED", { note: "", notify: false })).rejects.toThrow("marks as giftable");
  await mark(new Date());
  await setStatus(n, "ORDERED", { note: "", notify: false });
});
