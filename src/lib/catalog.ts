import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { quote, type PriceState, type Quote } from "./pricing";
import { ownStore } from "./retail";
import { photoOf } from "./text";

/**
 * Reads the catalog and prices it. Customers only ever receive the shapes
 * defined here: no source names, no other sources' offers, no owner's notes.
 */

export const pricingInclude = {
  categories: { select: { category: { select: { slug: true, name: true, kind: true } } } },
  offers: { include: { source: true } },
  brand: { select: { id: true, name: true, slug: true, hidden: true, offers: { include: { source: true } } } },
} satisfies Prisma.ProductInclude;

const cardInclude = {
  ...pricingInclude,
  images: { orderBy: { sort: "asc" }, take: 2, select: { url: true, alt: true } },
  variants: { orderBy: { sort: "asc" }, select: { size: true, color: true, availability: true } },
} satisfies Prisma.ProductInclude;

/** Every photo, for the places that show one color of a product. */
const allImages = { ...cardInclude, images: { orderBy: { sort: "asc" }, select: { url: true, alt: true } } } satisfies Prisma.ProductInclude;

type Priceable = Prisma.ProductGetPayload<{ include: typeof pricingInclude }>;
type CardRow = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

export function priceOf(p: Priceable, now = new Date()): Quote {
  return quote(
    {
      msrpCents: p.msrpCents,
      categorySlugs: p.categories.map((c) => c.category.slug),
      overrideCents: p.overrideCents,
      overrideUntil: p.overrideUntil,
      fromStores: p.retailIds.length > 0,
      brandOffers: p.brand.offers,
      productOffers: p.offers,
    },
    now,
  );
}

export interface Price {
  msrpCents: number;
  cents: number | null;
  state: PriceState;
  savingsCents: number;
  savingsBps: number;
}

export interface Card {
  id: string;
  slug: string;
  name: string;
  brand: { name: string; slug: string };
  image: { url: string; alt: string } | null;
  price: Price;
  available: boolean;
  isSample: boolean;
}

const publicPrice = (q: Quote): Price => ({
  msrpCents: q.msrpCents,
  cents: q.cents,
  state: q.state,
  savingsCents: q.savingsCents,
  savingsBps: q.savingsBps,
});

const toCard = (p: CardRow, q: Quote): Card => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  brand: { name: p.brand.name, slug: p.brand.slug },
  image: p.images[0] ?? null,
  price: publicPrice(q),
  available: p.availability !== "UNAVAILABLE",
  isSample: p.isSample,
});

/** Brands at least one program in use carries. */
export const carried = { offers: { some: { active: true, source: { active: true } } } } satisfies Prisma.BrandWhereInput;

/** What's on the shelves. Items kept from public stores leave when no program carries their brand any more. */
export const onSale = { status: "ACTIVE", brand: { hidden: false }, OR: [{ retailIds: { isEmpty: true } }, { brand: carried }] } satisfies Prisma.ProductWhereInput;

export async function cards(where: Prisma.ProductWhereInput, take?: number, orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ publishedAt: "desc" }]): Promise<Card[]> {
  const rows = await db.product.findMany({ where: { AND: [onSale, where] }, include: cardInclude, orderBy, take });
  return rows.map((p) => toCard(p, priceOf(p)));
}

/** The newest item from each of the brands with something new, so one brand's arrival isn't the whole shelf. */
export async function justIn(take: number, where: Prisma.ProductWhereInput = {}): Promise<Card[]> {
  const newest = await db.product.findMany({ where: { AND: [onSale, { availability: { not: "UNAVAILABLE" } }, where] }, distinct: ["brandId"], orderBy: [{ publishedAt: "desc" }, { msrpCents: "desc" }], select: { id: true }, take });
  return cards({ id: { in: newest.map((p) => p.id) } });
}

// ------------------------------------------------------------------ shop

const FAMILIES: [string, RegExp][] = [
  ["Black", /\b(?:black|onyx|raven)\b/i], ["White", /\b(?:white|ivory|cream|bone|vanilla|gardenia)\b/i], ["Grey", /\b(?:gr[ae]y|charcoal|heather|asphalt|graphite|slate|silver|pearl|smoke[dy]?|anthracite|pavement|cloud|lead)\b/i],
  ["Blue", /\b(?:blue|navy|teal|indigo|denim|sky|aqua|turquoise|dusk|cobalt|cyan)\b/i], ["Green", /\b(?:green|olive|moss|pine|forest|sage|mint|agave|fern|lime|thyme|juniper|cypress)\b/i],
  ["Brown", /\b(?:brown|tan|khaki|taupe|chestnut|cocoa|coffee|cedar|bark|sand|stone|beige|camel|walnut|oak|dune|clay|soapstone|calacatta)\b/i],
  ["Red", /\b(?:red|crimson|burgundy|maroon|cherry|brick|rust|lava)\b/i], ["Orange", /\b(?:orange|coral|apricot|mango|persimmon|ember)\b/i], ["Yellow", /\b(?:yellow|gold|mustard|lemon|pear)\b/i],
  ["Pink", /\b(?:pink|rose|fuchsia|magenta|blush)\b/i], ["Purple", /\b(?:purple|violet|plum|lavender|lilac|mauve|orchid)\b/i],
];
/** Colors to filter by. Makers name them freely ("Agave Green/Asphalt Grey"), so they're gathered by the first plain color in the main one. */
export function colorFamily(label: string): string {
  const main = label.split(/[/|]/)[0], hits = FAMILIES.flatMap(([name, test]) => { const m = test.exec(main); return m ? [{ name, at: m.index }] : []; });
  // The last word is the color itself: "Pine Green", "Rose Gold", "Stone Grey".
  return hits.sort((a, b) => b.at - a.at)[0]?.name ?? "Other";
}

export const SORTS = { top: "Featured", new: "Newest", savings: "Biggest savings", low: "Price, low to high", high: "Price, high to low", name: "Name" } as const;
export type Sort = keyof typeof SORTS;
export const PRICE_BANDS = [
  { id: "u50", label: "Under $50", min: 0, max: 5000 },
  { id: "50-150", label: "$50 to $150", min: 5000, max: 15000 },
  { id: "150-300", label: "$150 to $300", min: 15000, max: 30000 },
  { id: "300", label: "$300 and up", min: 30000, max: Infinity },
] as const;
export const SAVINGS_BANDS = [30, 40, 50] as const;

export interface ShopQuery {
  q: string;
  category: string[];
  brand: string[];
  size: string[];
  color: string[];
  /** Whose: men's, women's, or everything. */
  fit: "" | "men" | "women";
  price: string;
  savings: number;
  confirmed: boolean;
  sort: Sort;
  page: number;
}

type Params = Record<string, string | string[] | undefined>;

export function readShopQuery(params: Params): ShopQuery {
  const list = (k: string) => [params[k] ?? []].flat().flatMap((v) => v.split(",")).filter(Boolean).slice(0, 40);
  const one = (k: string) => [params[k] ?? ""].flat()[0].slice(0, 100);
  const sort = one("sort");
  const savings = Number(one("savings"));
  return {
    q: one("q").trim(),
    category: list("category"),
    brand: list("brand"),
    size: list("size"),
    color: list("color"),
    fit: one("fit") === "men" ? "men" : one("fit") === "women" ? "women" : "",
    price: PRICE_BANDS.some((b) => b.id === one("price")) ? one("price") : "",
    savings: (SAVINGS_BANDS as readonly number[]).includes(savings) ? savings : 0,
    confirmed: one("confirmed") === "1",
    sort: sort in SORTS ? (sort as Sort) : "top",
    page: Math.min(500, Math.max(1, Math.trunc(Number(one("page"))) || 1)),
  };
}

export const PAGE_SIZE = 24;

export interface Facet { value: string; label: string; count: number }

export interface ShopResult {
  cards: Card[];
  total: number;
  pages: number;
  facets: { activity: Facet[]; type: Facet[]; brand: Facet[]; size: Facet[]; color: Facet[]; fits: boolean };
}

/** Skis, ropes and boots come in hundreds of sizes between them. The ones most things come in are offered, and any already chosen. */
const common = (sizes: Facet[], chosen: string[]) => { const top = new Set([...sizes].sort((a, b) => b.count - a.count).slice(0, 40).map((f) => f.value)); return sizes.filter((f) => top.has(f.value) || chosen.includes(f.value)); };

const SIZE_ORDER = ["3XS", "XXS", "XS", "S", "S/M", "M", "M/L", "L", "L/XL", "XL", "XXL", "2XL", "3XL", "4XL", "5XL", "1X", "2X", "3X", "4X"];
const LENGTHS = ["Short", "Regular", "", "Tall", "Long"];
export function compareSizes(a: string, b: string): number {
  // "S Short" sits just before S.
  const [sa, la = ""] = a.split(" "), [sb, lb = ""] = b.split(" ");
  const ia = SIZE_ORDER.indexOf(sa.toUpperCase()), ib = SIZE_ORDER.indexOf(sb.toUpperCase());
  if (ia >= 0 && ib >= 0) return ia - ib || LENGTHS.indexOf(la) - LENGTHS.indexOf(lb);
  if (ia < 0 && LENGTHS.includes(a) && LENGTHS.includes(b)) return LENGTHS.indexOf(a) - LENGTHS.indexOf(b);
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return a.localeCompare(b, "en", { numeric: true });
}

const fitOf = (name: string): "men" | "women" | null => (/\bwomen['’]?s\b/i.test(name) ? "women" : /\bmen['’]?s\b/i.test(name) ? "men" : null);

export async function shop(query: ShopQuery): Promise<ShopResult> {
  const chosen = query.category.length ? await db.category.findMany({ where: { slug: { in: query.category } }, select: { slug: true, kind: true } }) : [];
  const picked = (kind: "ACTIVITY" | "TYPE") => chosen.filter((c) => c.kind === kind).map((c) => c.slug);
  const activities = picked("ACTIVITY"), types = picked("TYPE");
  const words = query.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  // Thousands of items are narrowed on the few facts the filters need. Only the page being shown is read in full.
  const where = { AND: [onSale, ...words.map((w) => ({ searchText: { contains: w } }))] } satisfies Prisma.ProductWhereInput;
  const [rows, makers, tagged, stocked] = await Promise.all([
    db.product.findMany({ where, select: { id: true, name: true, brandId: true, msrpCents: true, overrideCents: true, overrideUntil: true, availability: true, retailIds: true, offers: { include: { source: true } } }, orderBy: [{ publishedAt: "desc" }, { name: "asc" }] }),
    db.brand.findMany({ where: { hidden: false, products: { some: { status: "ACTIVE" } } }, select: { id: true, name: true, slug: true, offers: { include: { source: true } } } }),
    db.category.findMany({ select: { slug: true, name: true, kind: true, products: { where: { product: where }, select: { productId: true } } } }),
    db.$queryRaw<{ id: string; sizes: string[] | null; colors: string[] | null }[]>`SELECT v."productId" AS id, array_agg(DISTINCT v.size) FILTER (WHERE v.size <> '') AS sizes, array_agg(DISTINCT v.color) FILTER (WHERE v.color <> '') AS colors
      FROM "Variant" v JOIN "Product" p ON p.id = v."productId" WHERE p.status = 'ACTIVE' AND v.availability <> 'UNAVAILABLE' GROUP BY 1`,
  ]);
  const now = new Date();
  const brands = new Map(makers.map((b) => [b.id, b])), choices = new Map(stocked.map((v) => [v.id, v])), shelves = new Map<string, { slug: string; name: string; kind: "ACTIVITY" | "TYPE" }[]>();
  for (const { products, ...c } of tagged) for (const { productId } of products) { const on = shelves.get(productId); if (on) on.push(c); else shelves.set(productId, [c]); }
  const items = rows.flatMap((p) => {
    const brand = brands.get(p.brandId), tags = shelves.get(p.id) ?? [], can = choices.get(p.id);
    if (!brand) return [];
    const price = publicPrice(quote({ msrpCents: p.msrpCents, categorySlugs: tags.map((t) => t.slug), overrideCents: p.overrideCents, overrideUntil: p.overrideUntil, fromStores: p.retailIds.length > 0, brandOffers: brand.offers, productOffers: p.offers }, now));
    return [{ card: { id: p.id, name: p.name, brand, price, available: p.availability !== "UNAVAILABLE" }, tags, sizes: new Set(can?.sizes ?? []), colors: new Set((can?.colors ?? []).map(colorFamily)) }];
  });
  type Item = (typeof items)[number];

  const band = PRICE_BANDS.find((b) => b.id === query.price);
  const tests: Record<string, (i: Item) => boolean> = {
    // Skiing plus footwear means ski footwear, so the two kinds narrow each other.
    activity: (i) => !activities.length || i.tags.some((t) => activities.includes(t.slug)),
    type: (i) => !types.length || i.tags.some((t) => types.includes(t.slug)),
    brand: (i) => !query.brand.length || query.brand.includes(i.card.brand.slug),
    size: (i) => !query.size.length || query.size.some((s) => i.sizes.has(s)),
    // Something that isn't marked for either suits both.
    fit: (i) => !query.fit || fitOf(i.card.name) !== (query.fit === "men" ? "women" : "men"),
    color: (i) => !query.color.length || query.color.some((c) => i.colors.has(c)),
    price: (i) => {
      if (!band) return true;
      const cents = i.card.price.cents ?? i.card.price.msrpCents;
      return cents >= band.min && cents < band.max;
    },
    savings: (i) => i.card.price.savingsBps >= query.savings * 100,
    confirmed: (i) => !query.confirmed || i.card.price.state === "CONFIRMED",
  };
  const passes = (i: Item, except?: string) => Object.entries(tests).every(([k, test]) => k === except || test(i));

  // Each filter's counts ignore that filter itself, so picking one never empties its siblings.
  const tally = (except: string, values: (i: Item) => [string, string][]): Facet[] => {
    const found = new Map<string, Facet>();
    for (const i of items) {
      if (!passes(i, except)) continue;
      for (const [value, label] of values(i)) {
        const f = found.get(value);
        if (f) f.count += 1;
        else found.set(value, { value, label, count: 1 });
      }
    }
    return [...found.values()];
  };
  const byLabel = (a: Facet, b: Facet) => a.label.localeCompare(b.label);

  const matching = items.filter((i) => passes(i)).map((i) => i.card);
  type Lean = Item["card"];
  if (query.sort === "top") {
    // One from each brand, then another round, so a page is never one maker's: the makers with the most here first, and real gear before the small parts.
    // What can't be bought or has no price of its own waits its turn.
    const mine = new Map<string, Lean[]>(), place = new Map<string, number>();
    for (const c of matching) { const list = mine.get(c.brand.id); if (list) list.push(c); else mine.set(c.brand.id, [c]); }
    for (const list of mine.values()) [...list.filter((c) => c.price.msrpCents >= 7500), ...list.filter((c) => c.price.msrpCents < 7500)].forEach((c, i) => place.set(c.id, i + (c.price.msrpCents < 7500 ? 2 : 0) + (c.available ? 0 : 5000) + (c.price.cents === null ? 4 : 0)));
    matching.sort((a, b) => place.get(a.id)! - place.get(b.id)! || mine.get(b.brand.id)!.length - mine.get(a.brand.id)!.length || (a.name < b.name ? -1 : 1));
  }
  const paid = (c: Lean) => c.price.cents ?? c.price.msrpCents;
  if (query.sort === "savings") matching.sort((a, b) => b.price.savingsBps - a.price.savingsBps);
  if (query.sort === "low") matching.sort((a, b) => paid(a) - paid(b));
  if (query.sort === "high") matching.sort((a, b) => paid(b) - paid(a));
  if (query.sort === "name") matching.sort((a, b) => a.name.localeCompare(b.name));

  const start = (query.page - 1) * PAGE_SIZE, ids = matching.slice(start, start + PAGE_SIZE).map((c) => c.id);
  const page = new Map((await cards({ id: { in: ids } })).map((c) => [c.id, c]));
  return {
    cards: ids.flatMap((id) => page.get(id) ?? []),
    total: matching.length,
    pages: Math.max(1, Math.ceil(matching.length / PAGE_SIZE)),
    facets: {
      activity: tally("activity", (i) => i.tags.filter((t) => t.kind === "ACTIVITY").map((t) => [t.slug, t.name])).sort(byLabel),
      type: tally("type", (i) => i.tags.filter((t) => t.kind === "TYPE").map((t) => [t.slug, t.name])).sort(byLabel),
      brand: tally("brand", (i) => [[i.card.brand.slug, i.card.brand.name]]).sort(byLabel),
      size: common(tally("size", (i) => [...i.sizes].map((s) => [s, s])), query.size).sort((a, b) => compareSizes(a.label, b.label)),
      color: tally("color", (i) => [...i.colors].map((c) => [c, c])).sort(byLabel),
      fits: items.some((i) => fitOf(i.card.name) === "men") && items.some((i) => fitOf(i.card.name) === "women"),
    },
  };
}

// --------------------------------------------------------------- product

export interface ProductView extends Card {
  brandId: string;
  description: string;
  specs: { label: string; value: string }[];
  images: { url: string; alt: string }[];
  variants: { size: string; color: string; available: boolean; confirmed: boolean }[];
  categories: { slug: string; name: string }[];
  availability: "UNKNOWN" | "AVAILABLE" | "UNAVAILABLE";
  verifiedAt: Date | null;
  /** For an item kept current from public stores: where and when it was last looked at, and today's price there if it's on sale. */
  live: { at: Date; saleCents: number | null; store: string; own: boolean } | null;
}

/** The maker's own store goes by its name. Any other by its address. */
function storeName(brand: string, domain: string | null): { store: string; own: boolean } {
  const own = !domain || ownStore(brand, domain);
  return { store: own ? brand : domain, own };
}

export async function productView(slug: string): Promise<ProductView | null> {
  const p = await db.product.findFirst({
    where: { AND: [onSale, { slug }] },
    include: allImages,
  });
  if (!p) return null;
  return {
    ...toCard(p, priceOf(p)),
    brandId: p.brand.id,
    description: p.description,
    specs: readSpecs(p.specs),
    images: p.images,
    variants: p.variants.map((v) => ({ size: v.size, color: v.color, available: v.availability !== "UNAVAILABLE", confirmed: v.availability === "AVAILABLE" })),
    categories: p.categories.map((c) => ({ slug: c.category.slug, name: c.category.name })),
    availability: p.availability,
    verifiedAt: p.lastVerifiedAt,
    live: p.retailIds.length && p.retailAt ? { at: p.retailAt, saleCents: p.retailSaleCents, ...storeName(p.brand.name, p.retailStore) } : null,
  };
}

export function readSpecs(json: Prisma.JsonValue): { label: string; value: string }[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((s) => {
    const o = s as { label?: unknown; value?: unknown } | null;
    return o && typeof o.label === "string" && typeof o.value === "string" ? [{ label: o.label, value: o.value }] : [];
  });
}

/** Products that share the most categories with this one, its own brand breaking ties. */
export async function related(product: ProductView, take = 6): Promise<Card[]> {
  const fit = fitOf(product.name), doing = await db.category.findMany({ where: { kind: "ACTIVITY", slug: { in: product.categories.map((c) => c.slug) } }, select: { id: true } });
  const suits = { id: { not: product.id }, ...(fit && { NOT: { name: { startsWith: fit === "men" ? "Women" : "Men" } } }) } satisfies Prisma.ProductWhereInput;
  const same = doing.length ? { categories: { some: { categoryId: { in: doing.map((c) => c.id) } } } } : {};
  const [own, others] = await Promise.all([cards({ ...suits, brand: { slug: product.brand.slug }, availability: { not: "UNAVAILABLE" } }, take), justIn(take, { ...suits, ...same, brand: { slug: { not: product.brand.slug } } })]);
  const few = own.slice(0, Math.max(2, take - others.length));
  return [...few, ...others].slice(0, take);
}

// --------------------------------------------------------------- brands

export interface BrandCard { slug: string; name: string; products: number; bps: number | null; isSample: boolean }

const brandWithOffers = { offers: { include: { source: true } }, _count: { select: { products: { where: { status: "ACTIVE" } } } } } satisfies Prisma.BrandInclude;

/** The brand-wide rate a customer can expect: the best low-end among usable offers. */
export function brandRate(offers: Prisma.BrandOfferGetPayload<{ include: { source: true } }>[]): number | null {
  const q = quote({ msrpCents: 1_000_000, categorySlugs: [], overrideCents: null, overrideUntil: null, productOffers: [], brandOffers: offers.map((o) => ({ ...o, excludedCategories: [] })) });
  return q.cents === null ? null : q.savingsBps;
}

/** The only way a shopper's page looks brands up. */
export async function brandDirectory(where: Prisma.BrandWhereInput = {}): Promise<BrandCard[]> {
  const rows = await db.brand.findMany({ where: { AND: [{ hidden: false }, where] }, include: brandWithOffers, orderBy: { name: "asc" } });
  return rows.map((b) => ({ slug: b.slug, name: b.name, products: b._count.products, bps: brandRate(b.offers), isSample: b.isSample }));
}

export async function brandView(slug: string) {
  const b = await db.brand.findFirst({ where: { slug, hidden: false }, include: brandWithOffers });
  if (!b) return null;
  return { id: b.id, slug: b.slug, name: b.name, blurb: b.blurb, websiteUrl: b.websiteUrl, products: b._count.products, bps: brandRate(b.offers), isSample: b.isSample };
}

// ---------------------------------------------------------- collections

export async function collectionView(slug: string) {
  const c = await db.collection.findFirst({ where: { slug, published: true }, include: { products: { orderBy: { sort: "asc" }, select: { productId: true } } } });
  if (!c) return null;
  const order = new Map(c.products.map((p, i) => [p.productId, i]));
  const found = await cards({ id: { in: [...order.keys()] } });
  return { ...c, cards: found.sort((a, b) => order.get(a.id)! - order.get(b.id)!) };
}

/** Published collections that have something in them, the one in season first. */
export async function collections(now = new Date()) {
  const month = Number(new Intl.DateTimeFormat("en-US", { month: "numeric", timeZone: "America/Denver" }).format(now));
  const rows = await db.collection.findMany({
    where: { published: true, products: { some: { product: onSale } } },
    orderBy: [{ sort: "asc" }, { title: "asc" }],
  });
  return rows.sort((a, b) => Number(b.months.includes(month)) - Number(a.months.includes(month)));
}

// -------------------------------------------------- the person's own bag

export async function cartOf(userId: string) {
  const rows = await db.cartItem.findMany({ where: { userId }, include: { product: { include: allImages } }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => {
    // The bag, and the order made from it, show the color that was picked.
    const card = { ...toCard(r.product, priceOf(r.product)), image: photoOf(r.product.images, r.color) };
    const variant = r.product.variants.find((v) => v.size === r.size && v.color === r.color);
    const dropped = r.product.retailIds.length > 0 && !r.product.brand.offers.some((o) => o.active && o.source.active);
    const gone = r.product.status !== "ACTIVE" || dropped || r.product.brand.hidden || !card.available || variant?.availability === "UNAVAILABLE";
    return { id: r.id, size: r.size, color: r.color, quantity: r.quantity, card, gone };
  });
}

export type CartLine = Awaited<ReturnType<typeof cartOf>>[number];

export async function wishlistOf(userId: string) {
  const rows = await db.wishlistItem.findMany({
    where: { userId, product: onSale },
    include: { product: { include: cardInclude } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((r) => {
    const card = toCard(r.product, priceOf(r.product));
    // Only a move between two confirmed prices is news. An estimate settling is not a price change.
    const changed = r.savedConfirmed && card.price.state === "CONFIRMED" && r.savedCents !== null && card.price.cents !== null ? card.price.cents - r.savedCents : 0;
    const sizes = [...new Set(r.product.variants.map((v) => v.size).filter(Boolean))];
    const colors = [...new Set(r.product.variants.map((v) => v.color).filter(Boolean))];
    return { id: r.id, list: r.list, card, changedCents: changed, needsOptions: sizes.length > 1 || colors.length > 1 };
  });
}

export async function savedIds(userId: string): Promise<Set<string>> {
  return new Set((await db.wishlistItem.findMany({ where: { userId }, select: { productId: true } })).map((w) => w.productId));
}

// ---------------------------------------------------------- maintenance

/** Search covers the name, brand, categories and colors. Rebuilt whenever a product is saved. */
export function searchTextFor(p: { name: string; brandName: string; categories: string[]; colors: string[] }): string {
  return [p.brandName, p.name, ...p.categories, ...p.colors].join(" ").toLowerCase().replace(/['’]/g, "");
}

export async function uniqueSlug(base: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
  const root = base || "item";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root}-${n}`;
    if (!(await taken(slug))) return slug;
  }
}
