import { afterAll, beforeEach, expect, it } from "vitest";
import { brandDirectory, brandView, productView, readShopQuery, shop } from "@/lib/catalog";
import { connectionDetail, connections, dueByProgram } from "@/lib/connection-status";
import { db } from "@/lib/db";
import { applyProducts } from "@/lib/import-apply";
import { parseImport } from "@/lib/import-parse";
import { world } from "./setup";

let ev: { id: string };
const DAY = 864e5, ago = (days: number) => new Date(Date.now() - days * DAY);
beforeEach(async () => {
  await world();
  ev = await db.discountSource.create({ data: { slug: "expertvoice", name: "ExpertVoice", kind: "DIRECTORY" } });
});
afterAll(() => db.$disconnect());
const products = (text: string, publish = true) => applyProducts(parseImport(text, "products").products, ev.id, publish);
const sees = async () => JSON.stringify([await shop(readShopQuery({})), await brandDirectory()]);

it("puts a program's items in the shop at the owner's price, without naming the program", async () => {
  await products("brand,name,msrp,price,confirmed\nLoud Peak,Test Shell,400,233,yes");
  await products("brand,name,msrp,price\nQuiet Peak,Kept Back,400,211", false);
  const view = await sees();
  expect(view).toMatch(/Test Shell.*23300/);
  expect(view).not.toMatch(/Kept Back|21100|ExpertVoice/);
  expect((await brandDirectory()).map((b) => b.name)).toEqual(["Brand", "Loud Peak", "Quiet Peak"]);
  expect(await brandView("quiet-peak")).not.toBeNull();
  // Putting it in the shop later takes the same list again.
  await products("brand,name,msrp,price\nQuiet Peak,Kept Back,400,211");
  expect(await sees()).toContain("Kept Back");
});

it("shows a sold-out mark from a pasted page, and lifts it when the item is seen again", async () => {
  const [row] = parseImport("brand,name,msrp,price\nA,Hat,50,30", "products").products;
  const stock = async () => (await db.product.findFirstOrThrow({ where: { name: "Hat" } })).availability;
  await applyProducts([{ ...row, soldOut: true }], ev.id, true); expect(await stock()).toBe("UNAVAILABLE");
  await applyProducts([row], ev.id, true); expect(await stock()).toBe("UNAVAILABLE");
  await applyProducts([{ ...row, soldOut: false }], ev.id, true); expect(await stock()).toBe("UNKNOWN");
});

it("asks for another look when a price or an end date gets old", async () => {
  await products("brand,name,msrp,price,confirmed\nA,One,100,50,yes\nA,Two,100,50,yes\nA,Three,100,50,yes");
  expect(await dueByProgram()).toEqual([]);
  await db.productOffer.updateMany({ where: { product: { name: "One" } }, data: { lastVerifiedAt: ago(15) } });
  await db.productOffer.updateMany({ where: { product: { name: "Three" } }, data: { expiresAt: ago(1) } });
  expect(await dueByProgram()).toMatchObject([{ slug: "expertvoice", items: 2 }]);
  expect((await connectionDetail(ev.id)).map((i) => [i.product.name, i.due])).toEqual([["One", true], ["Three", true], ["Two", false]]);
  expect((await connections()).map((c) => [c.provider.slug, c.source !== null, c.due])).toEqual([["outdoor-prolink", false, 0], ["pursuit-prolink", false, 0], ["expertvoice", true, 2], ["the-north-face", false, 0]]);
  // An ended price isn't offered. One that's only due another look still is, with its date.
  expect(await productView("a-three")).toMatchObject({ price: { cents: null } });
  expect(await productView("a-one")).toMatchObject({ price: { cents: 5000 } });
});

it("keeps categories, colors and its own id through a price update", async () => {
  await products("brand,name,msrp,price,id,colors,categories\nA,Hat,50,30,sku1,Moss,Skiing");
  await db.productOffer.updateMany({ where: { product: { name: "Hat" } }, data: { expiresAt: ago(1) } });
  await products("brand,name,msrp,price\nA,Hat,50,25");
  const hat = await db.product.findUniqueOrThrow({ where: { externalId: "sku1" }, include: { offers: true } });
  expect(hat.searchText).toBe("a hat skiing moss");
  expect(hat.offers).toMatchObject([{ priceCents: 2500, expiresAt: null }]);
});
