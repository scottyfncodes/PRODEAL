import "server-only";
import { Prisma } from "@prisma/client";
import { carried, searchTextFor } from "./catalog";
import { db } from "./db";
import { madeBy, makerKey, firstSearches, mergeRetail, NORTH_FACE, readRetail, RETAIL_SLUG, retailKey, retailPhotos, SEARCHES, searchesFor, storeOffer, type Maker, type RetailGroup, type RetailItem } from "./retail";
import { brandKey, slugify } from "./text";

/**
 * Keeps the shop's brands current from public stores: whatever the owner's
 * programs carry. Uses Channel3's free, keyless search and lookup, the two tools
 * it documents, and sends nothing about anyone but a brand's name. Prices are
 * looked at again when an item is opened and once a day. What a brand makes is
 * searched for once a week, The North Face's once a day.
 */

const SERVICE = process.env.RETAIL_URL || "https://mcp.channel3.ai/";
export const HOUR = 36e5;
const DAILY = 20 * HOUR, WEEKLY = 6.5 * 24 * HOUR;

const makerOf = (brand: { matchKey: string; name: string }): Maker => (brand.matchKey === brandKey(NORTH_FACE.name) ? NORTH_FACE : { name: brand.name });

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

/** Runs a few at a time, and starts nothing new after `end`. One that fails is left out and counted. */
async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>, end = Infinity): Promise<{ done: R[]; failed: number; left: number }> {
  const queue = [...items], done: R[] = [];
  let failed = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      if (Date.now() >= end) { queue.unshift(next); return; }
      try { done.push(await work(next)); } catch (error) { failed += 1; console.error("Retail lookup:", (error as Error).message); }
    }
  }));
  return { done, failed, left: queue.length };
}

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

const live = { retailIds: { isEmpty: false }, status: { not: "ARCHIVED" } } satisfies Prisma.ProductWhereInput;
const kept = { variants: { orderBy: { sort: "asc" } }, brand: { select: { name: true, matchKey: true } } } satisfies Prisma.ProductInclude;

function variantsOf(g: RetailGroup) {
  const sizes = g.sizes.length ? g.sizes : [{ size: "", availability: "UNKNOWN" as const }];
  return sizes.flatMap(({ size, availability }) => (g.colors.length ? g.colors : [""]).map((color) => ({ size, color, availability }))).filter((v) => v.size || v.color).map((v, sort) => ({ ...v, sort }));
}
const same = (a: object[], b: object[], keys: string[]) => JSON.stringify(a, keys) === JSON.stringify(b, keys);

/** Brings one item up to date. What the owner wrote about it is left alone. True when only the time of the look has changed. */
async function update(p: Prisma.ProductGetPayload<{ include: typeof kept }>, items: RetailItem[], now: Date): Promise<boolean> {
  const g = mergeRetail(items);
  if (!g) { await db.product.update({ where: { id: p.id }, data: { availability: "UNAVAILABLE", retailAt: now } }); return false; }
  const variants = variantsOf(g), fresh = same(p.variants, variants, ["size", "color", "availability"]);
  const data = { msrpCents: g.regularCents ?? p.msrpCents, retailSaleCents: g.saleCents, retailStore: g.store, availability: g.inStock ? ("AVAILABLE" as const) : ("UNAVAILABLE" as const) };
  if (fresh && same([p], [data], Object.keys(data))) return true;
  await db.$transaction(async (tx) => {
    if (!fresh) {
      await tx.variant.deleteMany({ where: { productId: p.id } });
      await tx.variant.createMany({ data: variants.map((v) => ({ ...v, productId: p.id })) });
    }
    await tx.product.update({ where: { id: p.id }, data: { ...data, retailAt: now } });
  });
  return false;
}

/** Looks again at the live items among these that were last seen longer ago than `maxAge`. Says how many it couldn't. */
export async function freshen(where: Prisma.ProductWhereInput, maxAge = HOUR, timeout = 25_000, end = Infinity): Promise<{ checked: number; failed: number }> {
  const now = new Date();
  // Taking turns: two visitors on one item, or a service that's down, cause one lookup a minute and not many.
  const mine = await db.product.updateManyAndReturn({
    where: { AND: [where, live, { OR: [{ retailAt: null }, { retailAt: { lt: new Date(now.getTime() - maxAge) } }] }, { OR: [{ retailTriedAt: null }, { retailTriedAt: { lt: new Date(now.getTime() - 60_000) } }] }] },
    data: { retailTriedAt: now }, select: { id: true },
  });
  if (!mine.length) return { checked: 0, failed: 0 };
  const products = await db.product.findMany({ where: { id: { in: mine.map((m) => m.id) } }, include: kept, orderBy: { retailAt: { sort: "asc", nulls: "first" } } });
  // An item's listings stay together, so a lookup that fails never makes one look sold out.
  const batches: (typeof products)[] = [];
  let room = 0;
  for (const p of products) {
    if (room < p.retailIds.length) { batches.push([]); room = 40; }
    batches.at(-1)!.push(p); room -= p.retailIds.length;
  }
  const { done, failed } = await pool(batches, 4, async (batch) => {
    const found = new Map((await ask("get_products", { product_ids: batch.flatMap((p) => p.retailIds) }, timeout)).map((r) => [r.id, r]));
    if (!found.size) throw new Error("Nothing came back.");
    const as = [];
    for (const p of batch) if (await update(p, p.retailIds.flatMap((id) => readRetail(found.get(id), makerOf(p.brand)) ?? []), now)) as.push(p.id);
    if (as.length) await db.product.updateMany({ where: { id: { in: as } }, data: { retailAt: now } });
    return batch.length;
  }, end);
  return { checked: done.reduce((n, d) => n + d, 0), failed };
}

/** For a page about to be shown: never slower than a few seconds, and never an error. What's on file says when it was seen. */
export const freshenQuietly = (where: Prisma.ProductWhereInput, maxAge = HOUR) =>
  freshen(where, maxAge, 4000).catch((error) => { console.error("Retail lookup:", error); });

type Shelf = { id: string; name: string; matchKey: string };

/** Puts a brand's new items in the shop, and ties new listings to items already here. */
async function addRetail(brand: Shelf, items: RetailItem[]): Promise<number> {
  const house = makerOf(brand).store !== undefined;
  const [here, categories] = await Promise.all([db.product.findMany({ where: { brandId: brand.id }, select: { id: true, name: true, slug: true, retailIds: true, msrpCents: true } }), db.category.findMany()]);
  const known = new Set(here.flatMap((p) => p.retailIds)), slugs = new Set(here.map((p) => p.slug));
  // One item is often listed once per color. The same words at another price are another item, unless the name matches to the letter.
  const groups = here.map((p) => ({ old: p as typeof p | null, key: retailKey(p.name), name: p.name, cents: p.msrpCents as number | null, items: [] as RetailItem[] }));
  for (const i of items) {
    if (known.has(i.id) || !i.adult || i.vague) continue;
    known.add(i.id);
    // Other makers' listings come from many shops, each with its own idea of the price, so there the words decide.
    const key = retailKey(i.name), group = groups.find((g) => g.key === key && (!house || g.name === i.name || g.cents === null || i.regularCents === null || g.cents === i.regularCents));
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
        slug, name: g.name, brandId: brand.id, description: g.description, specs: g.specs, msrpCents: g.regularCents, retailSaleCents: g.saleCents, retailStore: g.store, retailIds: g.ids.slice(0, 20), retailAt: now, retailTriedAt: now,
        status: "ACTIVE", availability: "AVAILABLE", publishedAt: now, searchText: searchTextFor({ name: g.name, brandName: brand.name, categories: cats.map((c) => c.name), colors: g.colors }),
        images: { create: g.images.map((i, sort) => ({ ...i, sort })) }, variants: { create: variantsOf(g) }, categories: { create: cats.map((c) => ({ categoryId: c.id })) },
      },
    });
    added += 1;
  }
  return added;
}

/** The most searches one brand gets in a round. */
const LOOKS = 32;

/** Looks for everything one brand makes. It throws when most of the asking failed, and is tried again next round. */
async function stock(brand: Shelf): Promise<number> {
  const maker = makerOf(brand), house = maker.store !== undefined, full = new Map<string, Record<string, unknown>>(), done = new Set<string>();
  const known = new Set((await db.product.findMany({ where: { brandId: brand.id }, select: { retailIds: true } })).flatMap((p) => p.retailIds));
  const seen = new Set<string>();
  let failed = 0;
  // Searches name the listings, and a second call reads them in full.
  const look = async (queries: string[]) => {
    queries.forEach((q) => done.add(q));
    const round = await pool(queries, house ? 6 : 5, (query) => ask("search_products", { query }));
    const fresh = [...new Set(round.done.flat().filter((r) => typeof r.id === "string" && !seen.has(r.id) && madeBy(r, maker) && (!house || storeOffer(r, maker))).map((r) => r.id as string))];
    fresh.forEach((id) => seen.add(id));
    const read = await pool(chunks(fresh.filter((id) => !house || !known.has(id)), 40), 3, (ids) => ask("get_products", { product_ids: ids }));
    if (read.failed) throw new Error(`${brand.name}: its listings couldn't be read.`);
    for (const r of read.done.flat()) full.set(r.id as string, r);
    failed += round.failed;
  };
  // The first look shows what kinds of things a brand makes. Each kind then gets a look of its own.
  for (let next = house ? SEARCHES : firstSearches(maker); next.length; next = house ? [] : searchesFor(maker, [...full.values()]).filter((q) => !done.has(q)).slice(0, Math.max(0, LOOKS - done.size))) await look(next);
  if (failed * 2 > done.size) throw new Error(`${brand.name}: too much went unanswered.`);
  const added = await addRetail(brand, [...full.values()].flatMap((r) => readRetail(r, maker) ?? []));
  await db.brand.update({ where: { id: brand.id }, data: { catalogAt: new Date(), catalogSkipped: await skipped(brand.id, seen.size) } });
  return added;
}

/** How many of the listings found didn't make it into the shop. */
const skipped = async (brandId: string, seen: number) => Math.max(0, seen - (await db.product.findMany({ where: { brandId, retailIds: { isEmpty: false } }, select: { retailIds: true } })).flatMap((p) => p.retailIds).length);

export interface Round { checked: number; added: number; failed: number; /** Brands still waiting for their first or weekly look. */ left: number }

/**
 * A round: every item on file that's due, then the brands that are, the ones
 * waiting longest first. It stops starting new work when its time is up and the
 * next round carries on from there.
 */
export async function syncRetail({ sourceId, forMs = 230_000 }: { sourceId?: string; forMs?: number } = {}): Promise<Round> {
  const end = Date.now() + forMs, now = new Date();
  const house = await db.discountSource.findUnique({ where: { slug: RETAIL_SLUG } });
  if (house?.active) {
    const name = NORTH_FACE.name, matchKey = brandKey(name), brand = await db.brand.upsert({ where: { matchKey }, create: { matchKey, name, slug: slugify(name) }, update: {} });
    await db.brandOffer.upsert({ where: { brandId_sourceId: { brandId: brand.id, sourceId: house.id } }, create: { brandId: brand.id, sourceId: house.id }, update: {} });
  }
  const mine = { AND: [carried, { hidden: false, isSample: false }, sourceId ? { offers: { some: { sourceId, active: true } } } : {}] } satisfies Prisma.BrandWhereInput;
  const again = await freshen({ brand: mine }, sourceId ? HOUR : DAILY, 25_000, end);
  const all = await db.brand.findMany({ where: mine, orderBy: { catalogAt: { sort: "asc", nulls: "first" } }, select: { id: true, name: true, matchKey: true, catalogAt: true } });
  const due = all.filter((b) => !b.catalogAt || now.getTime() - b.catalogAt.getTime() > (makerOf(b).store ? DAILY : WEEKLY));
  const { done, failed, left } = await pool(due, 7, async (b) => {
    // Two rounds at once take different brands.
    const { count } = await db.brand.updateMany({ where: { id: b.id, OR: [{ catalogTriedAt: null }, { catalogTriedAt: { lt: new Date(Date.now() - 5 * 60_000) } }] }, data: { catalogTriedAt: new Date() } });
    return count ? stock(b) : 0;
  }, end);
  return { checked: again.checked, added: done.reduce((n, d) => n + d, 0), failed: again.failed + failed, left };
}

/** Starts on brands that have never been looked up as soon as someone visits, instead of at the next round. Does nothing while a round is under way. */
export async function carryOn(forMs?: number): Promise<Round | null> {
  const ago = (ms: number) => new Date(Date.now() - ms), mine = { AND: [carried, { hidden: false, isSample: false }] } satisfies Prisma.BrandWhereInput;
  const [waiting, busy] = await Promise.all([
    db.brand.count({ where: { ...mine, catalogAt: null, OR: [{ catalogTriedAt: null }, { catalogTriedAt: { lt: ago(5 * 60_000) } }] } }),
    db.brand.count({ where: { catalogTriedAt: { gt: ago(60_000) } } }),
  ]);
  return waiting && !busy ? syncRetail({ forMs }) : null;
}

/** The store's own page for an item, for the owner to buy it. Its address is short-lived, so it's asked for each time. */
export async function storePage(productId: string): Promise<string | null> {
  const p = await db.product.findUnique({ where: { id: productId }, select: { retailIds: true, retailStore: true, brand: { select: { name: true, matchKey: true } } } });
  if (!p?.retailIds.length) return null;
  const offers = (await ask("get_products", { product_ids: p.retailIds }, 8000)).flatMap((r) => storeOffer(r, makerOf(p.brand)) ?? []);
  const found = offers.find((o) => o.inStock && o.store === p.retailStore) ?? offers.find((o) => o.inStock) ?? offers[0];
  if (!found || !URL.canParse(found.url)) return null;
  const { protocol, hostname } = new URL(found.url);
  return protocol === "https:" && ["trychannel3.com", found.store].some((d) => hostname === d || hostname.endsWith(`.${d}`)) ? found.url : null;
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
    const match = (await ask("search_products", { query: `${p.brand.name} ${p.name}` })).find((r) => Array.isArray(r.brands) && r.brands.some((b) => makerKey(String(b?.name ?? "")) === makerKey(p.brand.name)) && sameItem(p.name, p.brand.name, String(r.title ?? "")));
    const photos = retailPhotos(match).slice(0, 3);
    if (!photos.length || (await db.productImage.count({ where: { productId: p.id } }))) return 0;
    await db.productImage.createMany({ data: photos.map((url, sort) => ({ productId: p.id, url, alt: `${p.brand.name} ${p.name}`, sort })) });
    return 1;
  });
  return done.reduce<number>((n, d) => n + d, 0);
}
