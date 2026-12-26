import "server-only";
import { Prisma } from "@prisma/client";
import { searchTextFor } from "./catalog";
import { db } from "./db";
import { mergeRetail, readRetail, RETAIL_SLUG, retailKey, retailPhotos, SEARCHES, storeOffer, type RetailGroup, type RetailItem } from "./retail";
import { brandKey, slugify } from "./text";

/**
 * Keeps The North Face's retail items current. Uses Channel3's free, keyless
 * search and lookup, the two tools it documents, and sends nothing about anyone.
 * Prices are looked at again when an item is opened and once a day.
 */

const SERVICE = process.env.RETAIL_URL || "https://mcp.channel3.ai/";
export const HOUR = 36e5;

export async function ask(tool: "search_products" | "get_products", args: object, timeout = 25_000): Promise<Record<string, unknown>[]> {
  const response = await fetch(SERVICE, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(timeout),
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  if (!response.ok) throw new Error(`Retail lookup answered ${response.status}.`);
  const text = await response.text(), events = text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("");
  const result = JSON.parse(events || text)?.result, products = result?.structuredContent?.products;
  if (result?.isError || !Array.isArray(products)) throw new Error("Retail lookup gave no list.");
  return products;
}

/** Runs a few at a time. One that fails is left out and counted. */
async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<{ done: R[]; failed: number }> {
  const queue = [...items], done: R[] = [];
  let failed = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      try { done.push(await work(next)); } catch (error) { failed += 1; console.error("Retail lookup:", (error as Error).message); }
    }
  }));
  return { done, failed };
}

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

const live = { retailIds: { isEmpty: false }, status: { not: "ARCHIVED" } } satisfies Prisma.ProductWhereInput;
const kept = { variants: { orderBy: { sort: "asc" } } } satisfies Prisma.ProductInclude;

function variantsOf(g: RetailGroup) {
  const sizes = g.sizes.length ? g.sizes : [{ size: "", availability: "UNKNOWN" as const }];
  return sizes.flatMap(({ size, availability }) => (g.colors.length ? g.colors : [""]).map((color) => ({ size, color, availability }))).filter((v) => v.size || v.color).map((v, sort) => ({ ...v, sort }));
}
const same = (a: object[], b: object[], keys: string[]) => JSON.stringify(a, keys) === JSON.stringify(b, keys);

/** Brings one item up to date. What the owner wrote about it is left alone. */
async function update(p: Prisma.ProductGetPayload<{ include: typeof kept }>, items: RetailItem[], now: Date) {
  const g = mergeRetail(items);
  if (!g) return db.product.update({ where: { id: p.id }, data: { availability: "UNAVAILABLE", retailAt: now } });
  const variants = variantsOf(g);
  return db.$transaction(async (tx) => {
    if (!same(p.variants, variants, ["size", "color", "availability"])) {
      await tx.variant.deleteMany({ where: { productId: p.id } });
      await tx.variant.createMany({ data: variants.map((v) => ({ ...v, productId: p.id })) });
    }
    await tx.product.update({ where: { id: p.id }, data: { ...(g.regularCents === null ? {} : { msrpCents: g.regularCents }), retailSaleCents: g.saleCents, availability: g.inStock ? "AVAILABLE" : "UNAVAILABLE", retailAt: now } });
  });
}

/** Looks again at the live items among these that were last seen longer ago than `maxAge`. Says how many it couldn't. */
export async function freshen(where: Prisma.ProductWhereInput, maxAge = HOUR, timeout = 25_000): Promise<{ checked: number; failed: number }> {
  const now = new Date();
  // Taking turns: two visitors on one item, or a service that's down, cause one lookup a minute and not many.
  const mine = await db.product.updateManyAndReturn({
    where: { AND: [where, live, { OR: [{ retailAt: null }, { retailAt: { lt: new Date(now.getTime() - maxAge) } }] }, { OR: [{ retailTriedAt: null }, { retailTriedAt: { lt: new Date(now.getTime() - 60_000) } }] }] },
    data: { retailTriedAt: now }, select: { id: true },
  });
  if (!mine.length) return { checked: 0, failed: 0 };
  const products = await db.product.findMany({ where: { id: { in: mine.map((m) => m.id) } }, include: kept });
  // An item's listings stay together, so a lookup that fails never makes one look sold out.
  const batches: (typeof products)[] = [];
  let room = 0;
  for (const p of products) {
    if (room < p.retailIds.length) { batches.push([]); room = 40; }
    batches.at(-1)!.push(p); room -= p.retailIds.length;
  }
  const { failed } = await pool(batches, 3, async (batch) => {
    const found = new Map((await ask("get_products", { product_ids: batch.flatMap((p) => p.retailIds) }, timeout)).map((r) => [r.id, readRetail(r)]));
    if (!found.size) throw new Error("Nothing came back.");
    for (const p of batch) await update(p, p.retailIds.flatMap((id) => found.get(id) ?? []), now);
  });
  return { checked: products.length, failed };
}

/** For a page about to be shown: never slower than a few seconds, and never an error. What's on file says when it was seen. */
export const freshenQuietly = (where: Prisma.ProductWhereInput, maxAge = HOUR) =>
  freshen(where, maxAge, 4000).catch((error) => { console.error("Retail lookup:", error); });

/** Puts new items in the shop, and ties new listings to items already here. */
export async function addRetail(items: RetailItem[]): Promise<number> {
  const source = await db.discountSource.findUnique({ where: { slug: RETAIL_SLUG } });
  if (!source) return 0;
  const brand = await db.brand.upsert({ where: { matchKey: brandKey(source.name) }, create: { matchKey: brandKey(source.name), name: source.name, slug: slugify(source.name) }, update: {} });
  await db.brandOffer.upsert({ where: { brandId_sourceId: { brandId: brand.id, sourceId: source.id } }, create: { brandId: brand.id, sourceId: source.id }, update: {} });
  const [here, categories] = await Promise.all([db.product.findMany({ where: { brandId: brand.id }, select: { id: true, name: true, slug: true, retailIds: true, msrpCents: true } }), db.category.findMany()]);
  const known = new Set(here.flatMap((p) => p.retailIds)), slugs = new Set(here.map((p) => p.slug));
  // One item is often listed once per color. The same words at another price are another item, unless the name matches to the letter.
  const groups = here.map((p) => ({ old: p as typeof p | null, key: retailKey(p.name), name: p.name, cents: p.msrpCents as number | null, items: [] as RetailItem[] }));
  for (const i of items) {
    if (known.has(i.id) || !i.adult || i.vague) continue;
    known.add(i.id);
    const key = retailKey(i.name), group = groups.find((g) => g.key === key && (g.name === i.name || g.cents === null || i.regularCents === null || g.cents === i.regularCents));
    if (group) { group.items.push(i); group.cents ??= i.regularCents; } else groups.push({ old: null, key, name: i.name, cents: i.regularCents, items: [i] });
  }
  let added = 0;
  // Mixed by listing id, so the newest shelf isn't thirty jackets in a row.
  for (const { old, items: group } of groups.filter((g) => g.items.length).sort((a, b) => (a.items[0].id < b.items[0].id ? -1 : 1))) {
    const g = mergeRetail(group)!, now = new Date();
    if (old) {
      // One entered by hand stays the owner's own.
      if (old.retailIds.length) await db.product.update({ where: { id: old.id }, data: { retailIds: [...old.retailIds, ...g.ids].slice(0, 20), retailAt: null } });
      continue;
    }
    if (g.regularCents === null || !g.inStock || !g.images.length) continue;
    let slug = slugify(`${brand.name} ${g.name}`);
    for (let n = 2; slugs.has(slug); n++) slug = `${slugify(`${brand.name} ${g.name}`)}-${n}`;
    slugs.add(slug);
    const cats = categories.filter((c) => g.categories.includes(c.slug));
    await db.product.create({
      data: {
        slug, name: g.name, brandId: brand.id, description: g.description, specs: g.specs, msrpCents: g.regularCents, retailSaleCents: g.saleCents, retailIds: g.ids.slice(0, 20), retailAt: now, retailTriedAt: now,
        status: "ACTIVE", availability: "AVAILABLE", publishedAt: now, searchText: searchTextFor({ name: g.name, brandName: brand.name, categories: cats.map((c) => c.name), colors: g.colors }),
        images: { create: g.images.map((i, sort) => ({ ...i, sort })) }, variants: { create: variantsOf(g) }, categories: { create: cats.map((c) => ({ categoryId: c.id })) },
      },
    });
    added += 1;
  }
  return added;
}

/** The whole round: every item on file, then a look for new ones. */
export async function syncRetail(): Promise<{ checked: number; added: number; failed: number }> {
  const source = await db.discountSource.findUnique({ where: { slug: RETAIL_SLUG } });
  if (!source?.active) return { checked: 0, added: 0, failed: 0 };
  const known = new Set((await db.product.findMany({ where: { retailIds: { isEmpty: false } }, select: { retailIds: true } })).flatMap((p) => p.retailIds));
  const [again, searched] = await Promise.all([freshen({}), pool(SEARCHES, 6, (query) => ask("search_products", { query }))]);
  const fresh = [...new Set(searched.done.flat().filter((r) => typeof r.id === "string" && !known.has(r.id) && storeOffer(r)).map((r) => r.id as string))];
  const looked = await pool(chunks(fresh, 40), 3, (ids) => ask("get_products", { product_ids: ids }));
  const added = await addRetail(looked.done.flat().flatMap((r) => readRetail(r) ?? []));
  const failed = again.failed + searched.failed + looked.failed;
  // Only a round that mostly worked counts as one.
  if (failed * 2 < SEARCHES.length) await db.discountSource.update({ where: { id: source.id }, data: { refreshedAt: new Date() } });
  return { checked: again.checked, added, failed };
}

/** The store's own page for an item, for the owner to buy it. Its address is short-lived, so it's asked for each time. */
export async function storePage(productId: string): Promise<string | null> {
  const p = await db.product.findUnique({ where: { id: productId }, select: { retailIds: true } });
  if (!p?.retailIds.length) return null;
  const offers = (await ask("get_products", { product_ids: p.retailIds }, 8000)).flatMap((r) => storeOffer(r) ?? []);
  const url = (offers.find((o) => o.inStock) ?? offers[0])?.url;
  return url && URL.canParse(url) && new URL(url).protocol === "https:" && /(^|\.)(trychannel3|thenorthface)\.com$/.test(new URL(url).hostname) ? url : null;
}

const plain = (s: string) => s.toLowerCase().replace(/[™®©'’]/g, "").replace(/[^a-z0-9/.]+/g, " ").trim().split(" ").filter(Boolean);
const TELLING = /\d|^(?:mens|womens|kids|boys|girls|youth|toddler|unisex|junior|jr|pro|plus|lite|ultra|mini|long|short|tall|wide|low|mid|high|hooded|hoodie|vest|jacket|pants?|bib)$/;

/** Whether a retail listing is this very item: every word of its name is there, and nothing extra that would make it another model. */
export function sameItem(name: string, brand: string, title: string): boolean {
  const ours = plain(name), theirs = plain(title.replace(/\|.*$/, "")), known = new Set([...ours, ...plain(brand)]), extra = theirs.filter((w) => !known.has(w));
  return ours.length > 1 && ours.every((w) => theirs.includes(w)) && extra.length <= 3 && !extra.some((w) => TELLING.test(w));
}

/** Finds a retail photo for items that have none. Only the photo is used, never a price or stock. */
export async function findPhotos(where: Prisma.ProductWhereInput, take = 60): Promise<number> {
  const day = new Date(Date.now() - 24 * HOUR);
  const bare = await db.product.findMany({ where: { AND: [where, { images: { none: {} }, isSample: false, status: { not: "ARCHIVED" }, OR: [{ retailTriedAt: null }, { retailTriedAt: { lt: day } }] }] }, include: { brand: true }, orderBy: { updatedAt: "desc" }, take });
  const { done } = await pool(bare, 4, async (p) => {
    await db.product.update({ where: { id: p.id }, data: { retailTriedAt: new Date() } });
    const match = (await ask("search_products", { query: `${p.brand.name} ${p.name}` })).find((r) => Array.isArray(r.brands) && r.brands.some((b) => brandKey(String(b?.name ?? "")) === p.brand.matchKey) && sameItem(p.name, p.brand.name, String(r.title ?? "")));
    const photos = retailPhotos(match).slice(0, 3);
    if (!photos.length || (await db.productImage.count({ where: { productId: p.id } }))) return 0;
    await db.productImage.createMany({ data: photos.map((url, sort) => ({ productId: p.id, url, alt: `${p.brand.name} ${p.name}`, sort })) });
    return 1;
  });
  return done.reduce<number>((n, d) => n + d, 0);
}
