import type { Availability } from "@prisma/client";
import { brandKey } from "./text";

/**
 * Reads a public retail listing of The North Face from Channel3, a product
 * search service. This is what the store sells to anyone. It knows nothing about
 * a membership, so nothing here is ever a program's own price or a checked one.
 * Anything that isn't plain is left out rather than guessed.
 */

export const RETAIL_SLUG = "the-north-face";
const BRAND = "The North Face", STORE = "thenorthface.com", PHOTOS = "cdn.trychannel3.com";

export interface RetailItem {
  id: string;
  name: string;
  /** Before any sale. Null when the store shows a sale price without saying what it was. */
  regularCents: number | null;
  /** Today's price, when it's less than the regular one. */
  saleCents: number | null;
  inStock: boolean;
  adult: boolean;
  /** It can't be ordered from this listing: clothes with no sizes, or a price that depends on a size it doesn't name. */
  vague: boolean;
  sizes: { size: string; availability: Availability }[];
  colors: string[];
  images: { url: string; alt: string }[];
  description: string;
  specs: { label: string; value: string }[];
  categories: string[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const cents = (v: unknown): number | null => (typeof v === "number" && v > 0 && v < 100_000 ? Math.round(v * 100) : null);

/** The store's own offer: new, in dollars, and sold by The North Face itself. */
export function storeOffer(raw: unknown): { url: string; nowCents: number; wasCents: number | null; inStock: boolean } | null {
  for (const o of arr(obj(raw).offers)) {
    const price = obj(o.price), now = cents(price.price), domain = str(o.domain).replace(/^www\./, "");
    if (domain === STORE && price.currency === "USD" && o.condition === "new" && now) return { url: str(o.url, 2000), nowCents: now, wasCents: cents(price.compare_at_price), inStock: o.availability === "InStock" };
  }
  return null;
}

/** A listing's photos, the main one first. */
export function retailPhotos(raw: unknown): string[] {
  return arr(obj(raw).images).flatMap((i) => {
    const url = str(i.url, 1000);
    return URL.canParse(url) && new URL(url).origin === `https://${PHOTOS}` && i.shot_type !== "packaging" && i.shot_type !== "product_information" ? [{ url, main: i.is_main_image === true }] : [];
  }).sort((a, b) => Number(b.main) - Number(a.main)).map((i) => i.url);
}

const SPELLING: [RegExp, string][] = [
  [/\bgore-?tex\b/gi, "GORE-TEX"], [/\btnf\b/gi, "TNF"], [/\bvectiv\b/gi, "VECTIV"], [/\bdryvent\b/gi, "DryVent"], [/\bthermoball\b/gi, "ThermoBall"],
  [/\bfuturelight\b/gi, "FUTURELIGHT"], [/\bfuturefleece\b/gi, "FUTUREFLEECE"], [/\bflashdry\b/gi, "FlashDry"], [/\bve 25\b/gi, "VE 25"], [/\bgtx\b/gi, "GTX"], [/\b([23])l\b/g, "$1L"], [/\bmcmurdo\b/gi, "McMurdo"], [/\b(?:usa|nse|hmlyn|rvst|tr|lt|wp|iv|vi)\b/gi, "$&"], [/\bTNF X\b/g, "TNF x"], [/(?<=\d)f\b/g, "F"],
  [/\b(\d) in (?=shorts)/gi, "$1\" "],
];

/** "The North Face Mens Cirque Down Jacket" and "Men’s Cirque Down Jacket | The North Face" are both "Men's Cirque Down Jacket". */
export function retailName(title: string): string {
  let name = title.replace(/[™®©]/g, "").replace(/[\u2010-\u2012\u2060]/g, "-").replace(/[’‘]/g, "'").replace(/\s*\|.*$/, "").replace(/\bthe north face\b(?:'s)?/gi, " ");
  for (const [found, right] of SPELLING) name = name.replace(found, (all, group) => (right === "$&" ? all.toUpperCase() : right.replace("$1", group)));
  name = name.replace(/\s+/g, " ").replace(/\b(wo)?men'?s'?(?=\s|$)/gi, (_, w) => (w ? "Women's" : "Men's")).replace(/^[\s,:-]+|[\s,:-]+$/g, "");
  const gender = /(?:^|\s)-?\s*(Men's|Women's)$/.exec(name) ?? /\s(Men's|Women's)\s/.exec(name);
  if (gender && !/^(?:Men's|Women's)/.test(name)) name = `${gender[1]} ${name.replace(gender[1], " ")}`.replace(/\s+-?\s*$/, "").replace(/\s+/g, " ");
  return name.slice(0, 160);
}

/** Two listings of one item, whatever their punctuation, word order and plurals. */
export const retailKey = (name: string) => name.toLowerCase().replace(/'/g, "").split(/[^a-z0-9.¼½¾]+/).filter((w) => w && w !== "down" && w !== "shoe" && w !== "shoes").map((w) => w.replace(/(?<=[a-z]{2})s$/, "")).sort().join(" ");

const COLOR_NAME = /^colou?r$/i;
const SIZE_NAME = /^(?:size|taille.*|größe|talla|taglia|tamanho|maat)$/i;
const SAME_SIZE: Record<string, string> = {
  "X-SMALL": "XS", SMALL: "S", SM: "S", MEDIUM: "M", MD: "M", LARGE: "L", LG: "L", "X-LARGE": "XL", "XX-LARGE": "XXL", "2XL": "XXL", "3X-LARGE": "3XL", XXXL: "3XL", XXXXL: "4XL", XXXS: "3XS",
  SHORT: "Short", SHT: "Short", REGULAR: "Regular", REG: "Regular", LONG: "Long", LNG: "Long", TALL: "Tall",
};
const LENGTH = "(?:Short|Regular|Long|Tall)", LETTER = "(?:3XS|XXS|XS|S|M|L|XL|XXL|[345]XL|[1234]X)";
const REAL_SIZE = new RegExp(`^(?:${LETTER}(?: ${LENGTH})?|${LETTER}/${LETTER}|${LENGTH}|W \\d{1,2}(?:\\.5)? / M \\d{1,2}(?:\\.5)?|\\d{1,2}(?:\\.5)?)$`);

/** A size said one way: "US 7 (EU 37)" is 7, "X-Small (Long)" is XS Long. Null for anything that isn't a size, which turns up. */
export function sizeLabel(raw: string): string | null {
  const bare = raw.trim().replace(/^US (.+?) ?\(.*\)$/i, "$1").replace(/^M (?=[\d.]+$)/, "").replace(/[()]/g, "");
  const size = / \/ /.test(bare) ? bare : bare.split(" ").map((w) => SAME_SIZE[w.toUpperCase()] ?? w).join(" ");
  return REAL_SIZE.test(size) ? size : null;
}

const TYPES: [RegExp, string][] = [[/shoe|boot|footwear|sandal|slipper/, "footwear"], [/tent|domes?\b|sleeping|camping/, "equipment"], [/bag|backpack|luggage|hat|beanie|glove|mitten|sock|scar|gaiter|headwear|belt/, "accessories"], [/clothing|outerwear/, "apparel"]];
/** What kind of thing it is, from its name alone. */
const NAMED: [RegExp, string][] = [
  [/\bsleeping bags?\b/i, "equipment"],
  [/\b(?:shoes?|boots?|booties?|sneakers?|sandals?|slippers?|mules?|clogs?|waders|chukkas?)\b/i, "footwear"],
  [/\b(?:hats?|beanies?|caps?|gloves?|mitts?|mittens?|socks?|gaiters?|balaclavas?|belts?|sunglasses|goggles?|backpacks?|packs?|duffels?|bags?|totes?|bottles?|watch(?:es)?)\b/i, "accessories"],
  [/\b(?:jackets?|parkas?|coats?|vests?|pants?|bibs?|shorts?|shirts?|tees?|t-shirts?|hood(?:y|ie|ies|ed)|fleece|pullovers?|sweaters?|leggings?|tights|bras?|dress(?:es)?|skirts?|crew|anoraks?|shells?|joggers?|sweatpants|baselayer|bottoms|henley|long-sleeve|½ zip|¼[ -]zip)\b/i, "apparel"],
  [/\b(?:tents?|skis|snowboards?|bindings?|helmets?|poles?|stoves?|coolers?|kayaks?|ropes?|harness(?:es)?|quickdraws?|rods?|reels?|bikes?|optics|binoculars?|scopes?|headlamps?|lanterns?|hammocks?|chairs?|knife|knives|pads?|quilts?)\b/i, "equipment"],
];
const ACTIVITIES: [RegExp, string[]][] = [
  [/\b(?:ski|skis|skiing|skiers?|snowboard\w*|snowsports?|freeride|on the slopes)\b/i, ["skiing", "snowboarding"]],
  [/\b(?:hik\w+|trails?|trek\w*|backpacking)\b/i, ["hiking"]],
  [/\b(?:bik(?:e|es|ing)|cycling|mtb)\b/i, ["cycling"]],
  [/\b(?:fish\w*|waders?|fly rods?|reels?)\b/i, ["fishing"]],
  [/\b(?:climb\w*|mountaineer\w*|alpinis\w+)\b/i, ["climbing"]],
  [/\b(?:tents?|sleeping bags?|camping|campsites?)\b/i, ["camping"]],
  [/\b(?:travel\w*|duffels?|luggage|suitcases?)\b/i, ["travel"]],
];

/** The shelves an item goes on, from what it's called. */
export function categoriesFor(name: string, type?: string): string[] {
  type ??= NAMED.find(([test]) => test.test(name))?.[1];
  return [...(type ? [type] : []), ...new Set(ACTIVITIES.flatMap(([test, slugs]) => (test.test(name) ? slugs : [])))];
}

export function readRetail(raw: unknown): RetailItem | null {
  const p = obj(raw), id = str(p.id, 40), offer = storeOffer(p), title = str(p.title, 300);
  if (!/^[\w-]{3,40}$/.test(id) || !offer || !title || !arr(p.brands).some((b) => brandKey(str(b.name)) === brandKey(BRAND))) return null;
  let name = retailName(title);
  if (name.length < 3) return null;

  const { nowCents, wasCents, inStock } = offer;
  // The store's regular prices are whole dollars. Anything else is a sale, and without the old price the regular one isn't known.
  const regularCents = wasCents !== null && wasCents > nowCents ? wasCents : nowCents % 100 === 0 ? nowCents : null;

  const variants = obj(p.variants), options = arr(variants.options), chosen = arr(variants.selected);
  const values = (test: (name: string) => boolean) => options.filter((o) => test(str(o.name))).flatMap((o) => arr(o.values)).filter((v) => v.exists === true && str(v.label, 60));
  const seen = new Map<string, string>();
  for (const v of values((n) => COLOR_NAME.test(n))) {
    const label = str(v.label, 60), key = label.toLowerCase().replace(/gray/g, "grey").replace(/[^a-z]+/g, "");
    if (key && !seen.has(key)) seen.set(key, label);
  }
  const choices = [...seen.values()].slice(0, 16), only = str(chosen.find((c) => COLOR_NAME.test(str(c.name)))?.label, 60);
  // With nothing to choose from, the listing may still say which color it is.
  const colors = choices.length ? choices : only ? [only] : [];

  // A size's stock is counted across every shop that sells the item. It's only The North Face's own when nobody else does.
  const alone = arr(p.offers).length === 1 && !choices.length;
  const found = new Map<string, Availability>(), named = values((n) => SIZE_NAME.test(n)), sized = named.length ? named : values((n) => /^length$/i.test(n));
  for (const v of sized) {
    const size = sizeLabel(str(v.label, 40));
    if (!size) continue;
    const stock: Availability = v.available === "OutOfStock" && !choices.length ? "UNAVAILABLE" : v.available === "InStock" && alone ? "AVAILABLE" : "UNKNOWN";
    found.set(size, stock);
  }
  // "5" beside S, M and L is a length, not a size.
  if ([...found.keys()].some((s) => /^[SML]$/.test(s))) for (const s of [...found.keys()]) if (/^\d/.test(s) && !s.endsWith("X") && !s.endsWith("XL") && !s.endsWith("XS")) found.delete(s);
  const trail = arr(obj(p.category).path).map((c) => str(c.slug)).filter((s) => s !== "apparel-accessories").concat(str(obj(p.category).slug)).join(" ");
  // A duffel's price goes by its size, so the listing has to say which one this is.
  const bySize = /duffel|luggage|suitcase/.test(trail) || /\bduffel\b/i.test(name), size = str(chosen.find((c) => SIZE_NAME.test(str(c.name)))?.label, 20);
  if (bySize && size && !name.toLowerCase().split(/[^a-z0-9.]+/).includes(size.toLowerCase())) name = `${name}, ${size}`;

  const description = str(p.description, 4000), words = `${name} ${Array.isArray(p.key_features) ? p.key_features.map((f) => str(f)).join(" ") : ""}`;
  const type = NAMED.find(([test]) => test.test(name))?.[1] ?? TYPES.find(([test]) => test.test(trail))?.[1], worn = type === "apparel" || type === "footwear";
  // Many titles leave out whose it is, and the listing says so beside them.
  const whose = p.gender === "male" ? "Men's" : p.gender === "female" ? "Women's" : "";
  if (worn && whose && !/\b(?:men's|women's|unisex)\b/i.test(name) && ![...found.keys()].some((s) => s.startsWith("W "))) name = `${whose} ${name}`;
  const vague = bySize ? !size : worn && !found.size;
  const materials = Array.isArray(p.materials) ? p.materials.map((m) => str(m, 80)).filter(Boolean).slice(0, 4).join(", ") : "";

  return {
    id, name, regularCents, saleCents: regularCents === null || nowCents < regularCents ? nowCents : null, inStock, vague,
    adult: !["kids", "toddler", "infant", "newborn"].includes(str(p.age)) && !/\b(?:kids?|boys?|girls?|toddlers?|baby|infants?|teens?|youth)\b|\bcollection$|gift card/i.test(name),
    sizes: bySize ? [] : [...found].map(([label, availability]) => ({ size: label, availability })).slice(0, 40), colors,
    images: retailPhotos(p).slice(0, 5).map((url) => ({ url, alt: `${BRAND} ${name}${colors.length === 1 ? ` in ${colors[0]}` : ""}` })), description,
    specs: materials ? [{ label: "Materials", value: materials }] : [],
    categories: categoriesFor(words, type),
  };
}

export interface RetailGroup extends Omit<RetailItem, "id" | "adult" | "vague"> { ids: string[] }

/** One item from its listings, which the store often splits by color. */
export function mergeRetail(items: RetailItem[]): RetailGroup | null {
  const [first] = [...items].sort((a, b) => Number(b.inStock) - Number(a.inStock) || Number(b.regularCents !== null) - Number(a.regularCents !== null) || b.images.length - a.images.length);
  if (!first) return null;
  // When listings disagree on the regular price the higher one stands, so nobody is quoted less than it may be.
  const regular = items.flatMap((i) => i.regularCents ?? []), stocked = items.filter((i) => i.inStock);
  const sizes = new Map<string, Availability>();
  const better = (a: Availability | undefined, b: Availability): Availability => (a === "AVAILABLE" || b === "AVAILABLE" ? "AVAILABLE" : a === "UNKNOWN" || b === "UNKNOWN" ? "UNKNOWN" : b);
  for (const i of items) for (const s of i.sizes) sizes.set(s.size, better(sizes.get(s.size), i.inStock ? s.availability : "UNAVAILABLE"));
  return {
    ids: items.map((i) => i.id), name: first.name, regularCents: regular.length ? Math.max(...regular) : null,
    saleCents: stocked.some((i) => i.saleCents !== null) ? Math.min(...stocked.flatMap((i) => i.saleCents ?? [])) : null, inStock: stocked.length > 0,
    sizes: [...sizes].map(([size, availability]) => ({ size, availability })),
    // Part of the colors would look like all of them.
    colors: items.every((i) => i.colors.length) ? [...new Set(items.flatMap((i) => i.colors))].slice(0, 16) : [],
    // One listing for each color: a photo or two of each.
    images: items.length > 1 && items.every((i) => i.colors.length === 1) ? [first, ...items.filter((i) => i !== first)].flatMap((i) => i.images.slice(0, 2)).slice(0, 10) : first.images, description: first.description, specs: first.specs, categories: first.categories,
  };
}

/** What to look for. Each search gives a handful of items, so it takes many narrow ones to see the range. */
const WORN = ["down jacket", "nuptse puffer jacket", "insulated parka", "rain jacket", "ski jacket", "ski pants bibs", "fleece jacket", "fleece pullover quarter zip", "softshell jacket", "windbreaker jacket", "summit series jacket", "insulated vest", "hoodie", "sweatpants joggers", "base layer top", "base layer bottoms", "hiking pants", "shorts", "long sleeve shirt", "t-shirt", "gloves mittens", "waterproof hiking boots", "hiking shoes", "trail running shoes", "winter boots", "slippers mules"];
const GEAR = ["backpack daypack", "borealis backpack", "technical climbing backpack", "base camp duffel", "rolling luggage", "tent", "sleeping bag", "beanie", "baseball cap", "socks", "neck gaiter balaclava", "waist pack lumbar"];
export const SEARCHES = [...["mens", "womens"].flatMap((who) => WORN.map((what) => `The North Face ${who} ${what} ${STORE}`)), ...GEAR.map((what) => `The North Face ${what} ${STORE}`)];
