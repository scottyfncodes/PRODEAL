import type { Availability } from "@prisma/client";
import { brandKey, slugify } from "./text";

/**
 * Reads a public retail listing from Channel3, a product search service. This is
 * what stores sell to anyone. It knows nothing about a membership, so nothing
 * here is ever a program's own price or a checked one. Anything that isn't plain
 * is left out rather than guessed.
 */

export const RETAIL_SLUG = "the-north-face";
const STORE = "thenorthface.com", PHOTOS = "cdn.trychannel3.com";

/** Whose listings to read. With a `store`, only that store's own price and stock count. */
export interface Maker { name: string; store?: string }
export const NORTH_FACE: Maker = { name: "The North Face", store: STORE };

/** Shops that sell this gear new, at a price of their own. Resale, auction and fashion sites say nothing about a regular price. */
const SHOPS = new Set(`rei.com backcountry.com evo.com campsaver.com publiclands.com dickssportinggoods.com scheels.com als.com basspro.com cabelas.com campmor.com ems.com llbean.com enwild.com
  bhphotovideo.com adorama.com focuscamera.com opticsplanet.com academy.com sportsmans.com christysports.com bentgate.com ascentoutdoors.com grivetoutdoors.com outandbackoutdoor.com zappos.com nordstrom.com
  bestbuy.com crutchfield.com paragonsports.com murdochs.com kenetrek.com titlenine.com backcountrygear.com competitivecyclist.com jensonusa.com fleetfeet.com runningwarehouse.com roadrunnersports.com
  tackledirect.com avidmax.com skis.com the-house.com sunandski.com powder7.com cascadedesigns.com moosejaw.com garagegrowngear.com nrs.com austinkayak.com paddling.com
  jaxgoods.com sunnysports.com summithut.com rockcreek.com worldwidecyclery.com performancebike.com modernbike.com etrailer.com realtruck.com
  tacticalgear.com lapolicegear.com blackovis.com gohunt.com eurooptic.com fishusa.com rackattack.com orsracksdirect.com equipesport.com huckberry.com blauerboardshop.com utahskis.com skiessentials.com tactics.com revzilla.com biketiresdirect.com elliottsboots.com framesdirect.com`.split(/\s+/));
/** Closeout shops: the price they cross out counts, what they charge and stock doesn't. */
const OUTLETS = new Set(["geartrade.com", "sierra.com", "steepandcheap.com", "levelninesports.com"]);

export interface RetailItem {
  id: string;
  name: string;
  /** Where the price and stock were seen, as a domain. */
  store: string;
  /** Before any sale. Null when it can't be told from what the stores show. */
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

const GENERIC = new Set(["optics", "optic", "racing", "footwear", "running", "outdoor", "outdoors", "helmets", "skis", "ski", "snow", "apparel", "knives", "wetsuits", "gear", "eyewear", "socks", "rope", "ropes", "boots", "packraft", "snowboards", "bikes", "cycling", "sports", "watersports", "designs", "nutrition", "skins", "clothing", "packs", "shoes", "brand", "official", "us", "electronics"]);
/** "Smith Optics" and "SMITH" are one maker: the words that only say what it sells are dropped. */
export function makerKey(name: string): string {
  const words = slugify(name).split("-"), kept = words.filter((w) => !GENERIC.has(w));
  return brandKey((kept.length ? kept : words).join(" "));
}

export interface StoreOffer { url: string; store: string; regularCents: number | null; nowCents: number; inStock: boolean }
interface Seen extends StoreOffer { wasCents: number | null; own: boolean; outlet: boolean; slip: boolean }
/** The most one shop is believed about alone. */
const LONE = 250_000;

const OWN = new RegExp(`^(?:${[...GENERIC, "equipment", "usa", "america", "na", "store", "shop", "mountaineering", "mtn", "pro", "co", "life", "world", "ride", "wear"].join("|")})*$`);
/** Whether a web address is the maker's own: "us.icebreaker.com", "blackdiamondequipment.com". A name with anything else added isn't. */
export function ownStore(maker: string, domain: string): boolean {
  const key = makerKey(maker), [name, end] = domain.toLowerCase().split(".").slice(-2), bare = (name ?? "").replace(/[^a-z0-9]/g, "").replace(/^the/, "");
  return key.length > 2 && ["com", "us", "co"].includes(end) && bare.startsWith(key) && OWN.test(bare.slice(key.length));
}

/** Prices the same to within the change: $74.95 at one shop and $75 at the next. */
const alike = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.02;
/** $119, $119.95 and $119.99 are asked every day. $118.97 is a markdown somebody forgot to label. */
const everyday = (c: number) => [0, 50, 90, 95, 99].includes(c % 100);

/** What stores ask for it new, in dollars: the regular price, today's, and where. Null when no store that counts has it. */
export function storeOffer(raw: unknown, maker: Maker = NORTH_FACE): StoreOffer | null {
  const seen = arr(obj(raw).offers).flatMap((o): Seen[] => {
    const price = obj(o.price), nowCents = cents(price.price), store = str(o.domain).toLowerCase().replace(/^www\./, ""), url = str(o.url, 2000);
    // $2,027 for a 2027 ski is its year, in the wrong place.
    if (price.currency !== "USD" || o.condition !== "new" || !nowCents || /^20[23]\d00$/.test(String(nowCents))) return [];
    const own = maker.store ? store === maker.store : ownStore(maker.name, store), outlet = OUTLETS.has(store), was = cents(price.compare_at_price);
    if (!own && (maker.store || (!outlet && !SHOPS.has(store)))) return [];
    // A crossed-out price many times over is a slip in the store's own data, so what the regular price is isn't known.
    const slip = was !== null && was > nowCents * 4.5;
    return [{ url, store, own, outlet, slip, nowCents, wasCents: was !== null && was > nowCents && !slip ? was : null, regularCents: null, inStock: o.availability === "InStock" }];
  });
  const selling = seen.filter((o) => !o.outlet);
  if (!selling.length) return null;

  let regularCents: number | null;
  if (maker.store) {
    // The North Face's regular prices are whole dollars. Anything else is a sale, and without the old price the regular one isn't known.
    const { wasCents, nowCents, slip } = selling[0];
    regularCents = wasCents ?? (nowCents % 100 === 0 && !slip ? nowCents : null);
  } else {
    const says = seen.flatMap((o) => (o.wasCents ? [{ ...o, asks: o.wasCents }] : !o.outlet && !o.slip && everyday(o.nowCents) ? [{ ...o, asks: o.nowCents }] : [])).sort((a, b) => b.asks - a.asks);
    // The highest price two stores agree on. Failing that the maker's own, or the only one going, unless stores are far apart.
    const agreed = says.find((o) => says.some((x) => x.store !== o.store && alike(x.asks, o.asks))) ?? says.find((o) => o.own);
    // One shop's word isn't enough for a very high price: some lose the decimal point.
    regularCents = (agreed ?? (says.length && says[0].asks <= Math.min(says.at(-1)!.asks * 1.5, LONE) ? says[0] : null))?.asks ?? null;
  }
  // The cheapest that has it, the maker's own store first when it's no dearer.
  const [best] = [...selling].sort((a, b) => Number(b.inStock) - Number(a.inStock) || (alike(a.nowCents, b.nowCents) ? Number(b.own) - Number(a.own) : a.nowCents - b.nowCents));
  return { url: best.url, store: best.store, nowCents: best.nowCents, regularCents, inStock: best.inStock };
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
  [/\bfuturelight\b/gi, "FUTURELIGHT"], [/\bfuturefleece\b/gi, "FUTUREFLEECE"], [/\bflashdry\b/gi, "FlashDry"], [/\bve 25\b/gi, "VE 25"], [/\bgtx\b/gi, "GTX"], [/\b([23])l\b/g, "$1L"], [/\bmcmurdo\b/gi, "McMurdo"], [/\b(?:usa|nse|hmlyn|rvst|tr|lt|wp|ii|iii|iv|vi|pfd|ytv|gw|slr|mtb|led|spf|boa|mips)\b/gi, "$&"], [/\bTNF X\b/g, "TNF x"], [/(?<=\d)f\b/g, "F"],
  [/\b(\d) in (?=shorts)/gi, "$1\" "],
];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The maker's name wherever a title repeats it, in full or without "Optics" or "Footwear". */
function makerIn(maker: Maker): RegExp {
  const words = maker.name.split(/\s+/), short = words.filter((w) => !GENERIC.has(w.toLowerCase())).join(" ") || maker.name;
  const written = (n: string) => escaped(n).replace(/['’]/g, "['’]?").replace(/ /g, "[ -]?"), any = [...new Set([maker.name, short])].map(written).join("|");
  return new RegExp(`(?<![\\w-])(?:${any})(?:'s)?(?![\\w])|^${written(maker.name.replace(/ usa$/i, ""))}(?= )`, "gi");
}

/** "The North Face Mens Cirque Down Jacket" and "Men’s Cirque Down Jacket | The North Face" are both "Men's Cirque Down Jacket". */
export function retailName(title: string, maker: Maker = NORTH_FACE): string {
  let name = title.replace(/[™®©]/g, "").replace(/[\u2010-\u2012\u2060]/g, "-").replace(/[’‘]/g, "'").replace(/\s*\|.*$/, "").replace(makerIn(maker), " ").replace(/\s+in\s+(?:[a-z]+\s+)?(?:black|white|blue|navy|green|olive|red|gr[ae]y|brown|tan|orange|yellow|pink|purple)\b[^a-z]*$/i, "");
  for (const [found, right] of SPELLING) name = name.replace(found, (all, group) => (right === "$&" ? all.toUpperCase() : right.replace("$1", group)));
  name = name.replace(/\s+/g, " ").replace(/\b(wo)?men'?s'?(?=\s|$)/gi, (_, w) => (w ? "Women's" : "Men's")).replace(/^[\s,:-]+|[\s,:-]+$/g, "");
  const gender = /(?:^|\s)-?\s*(Men's|Women's)$/.exec(name) ?? /\s(Men's|Women's)\s/.exec(name);
  if (gender && !/^(?:Men's|Women's)/.test(name)) name = `${gender[1]} ${name.replace(gender[1], " ")}`.replace(/\s+-?\s*$/, "").replace(/\s+/g, " ");
  name = name.replace(/(?: -)+ -(?= )/g, " -").replace(/ - \+ /g, " + ").replace(/[\s,-]+one size(?: fits (?:most|all))?$/i, "");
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

/** Other makers' sizes: pants by waist and length, skis in cm, packs in liters. A color sometimes comes along with it. */
export function anySize(raw: string): string | null {
  for (const part of [raw, ...raw.split(/,|\s\/\s|\|/)].map((t) => t.trim())) {
    const bare = part.replace(/^EU [\d.]+ \(US ([\d.]+)\)$/i, "$1").replace(/ one size$/i, "").replace(/\s*\(.*\)$/, "").replace(/^(?:US|Size)\s+/i, "").replace(/^(\d+)\.0(?!\d)/, "$1"), words = bare.replace(/\bextra[ -](small|large)\b/gi, "X-$1").split("/").map((w) => sizeLabel(w.trim()) ?? w.trim());
    const size = words.length > 1 && words.every((w) => /^\d?X{0,3}[SML]$/.test(w)) ? words.join("/") : sizeLabel(words.join("/"));
    if (size) return size;
    if (/^\d{2} ?[x/] ?\d{2}$/i.test(bare)) return bare.replace(/ ?[x/] ?/i, "x");
    if (/^\d{1,3}(?:\.\d)? ?(?:cm|mm|l|m|in|oz|p)?$/i.test(bare)) return bare.toLowerCase().replace(/(\d) ?l$/, "$1 L").replace(/(\d) ?(cm|mm|in|oz|m)$/, "$1 $2").replace(/(\d) ?p$/, "$1P");
  }
  return null;
}

const TYPES: [RegExp, string][] = [[/shoe|boot|footwear|sandal|slipper/, "footwear"], [/tent|domes?\b|sleeping|camping/, "equipment"], [/bag|backpack|luggage|\bhats?\b|beanie|glove|mitten|sock|scar|gaiter|headwear|belt/, "accessories"], [/clothing|outerwear/, "apparel"]];
/** Words that say what a thing is and nothing about which one. */
const KIND = /^(?:jackets?|parkas?|coats?|vests?|pants?|bibs?|shorts?|shirts?|tees?|hood(?:y|ie|ies|ed)|fleece|pullovers?|sweaters?|leggings?|tights|bras?|dress|skirts?|shoes?|boots?|sandals?|slippers?|hats?|beanies?|caps?|gloves?|mitts?|mittens?|socks?|belts?|headbands?|sunglasses|goggles?|backpacks?|packs?|bags?|tents?|skis?|snowboards?|helmets?|poles?|stoves?|coolers?|ropes?|harness|sleeping|pads?|down|insulated|waterproof|lightweight|hiking|climbing|running|trail|camping|cycling|snow|winter|rain|black|white|blue|grey|gray|green|red|small|medium|large|xs|xl|and|with|for|the|in|short|long|sleeve|crew|jersey|wool|cotton|nylon)$/i;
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
  [/\b(?:bik(?:e|es|ing)|bicycles?|cycling|mtb)\b/i, ["cycling"]],
  [/\b(?:fish\w*|waders?|fly rods?|fly[ -]tying|reels?)\b/i, ["fishing"]],
  [/\b(?:climb\w*|mountaineer\w*|alpinis\w+)\b/i, ["climbing"]],
  [/\b(?:tents?|sleeping bags?|camping|campsites?)\b/i, ["camping"]],
  [/\b(?:travel\w*|duffels?|luggage|suitcases?)\b/i, ["travel"]],
];

/** The shelves an item goes on, from what it's called. */
export function categoriesFor(name: string, type?: string): string[] {
  type ??= NAMED.find(([test]) => test.test(name))?.[1];
  return [...(type ? [type] : []), ...new Set(ACTIVITIES.flatMap(([test, slugs]) => (test.test(name) ? slugs : [])))];
}

/** Goods whose price goes by their size, so a listing has to say which size its price is for. */
const BY_SIZE = /duffel|luggage|suitcase/, BY_SIZE_TOO = /tent|tarp|shelter|sleeping|quilt|hammock|cooler|bottle|tumbler|mug|cup|rope|webbing|cordage|dry-?bag|sack|cookware|pots?\b|stove|kayak|canoe|raft|paddle|binocular|scope|rug|blanket|awning|crate/;
/** What an ending says about the item itself. Any other on clothes and shoes is its color. */
const MEANS = /\b(?:ski|snow|pair|pack|long|short|regular|tall|wide|narrow|slim|relaxed|low|mid|high|men|women|insulated|waterproof|lined|sale|new|set)\b/i;
const NOT_GEAR = /\b(?:replacement|spare|sticker|decal|gift ?card|patch kit|repair kit|strollers?|car seats?|ammo|ammunition|rifles?|shotguns?|pistols?|handguns?|cbd|tennis|pickleball|padel|racquet|batting|(?:cine )?lens(?:es)? (?:set|kit)|used|demo|jr|refurbished|blemished|jr\d+\w*)\b/i;
const KIDS = /\b(?:kids?|boys?|girls?|toddlers?|baby|infants?|teens?|youth|juniors?)\b['’]?s?|\bcollection$|gift card/i;

/**
 * Names another company sells under too, with the kinds of things (Channel3's
 * category) that are the right maker's. JBL is the speakers, not the spearguns.
 */
const SHARED: Record<string, RegExp> = {
  jbl: /audio-components (?:speakers|headphones-headsets)(?!.*(?:subwoofers|outdoor-speakers))/, moment: /ski|snow|clothing|hats/, sherpa: /vehicle/, tune: /vehicle/, zag: /ski|snow/, zeiss: /(?:^| )optics(?: |$)/,
};
/** What to ask for from a maker of something other than outdoor gear. Only what its own store sells counts: the rest is bulk packs and installers' parts. */
const ASKS: Record<string, string[]> = {
  jbl: ["flip", "flip 7", "charge", "charge 6", "go", "grip", "grip speaker", "clip 5 speaker", "xtreme speaker", "boombox 3 speaker", "partybox 520", "partybox 320 speaker", "authentics", "soundbar", "bar soundbar", "live headphones", "tune headphones", "tour one headphones", "endurance sport earbuds", "wave earbuds", "quantum gaming headset"],
};
/** Whether it's really somebody else's: "Santa Cruz Blur CC", listed under Fox Racing for its fork. */
function anothers(p: Record<string, unknown>, title: string, maker: Maker): boolean {
  const first = str(arr(p.brands)[0]?.name), short = makerKey(first), key = makerKey(maker.name);
  // "BCA" is Backcountry Access said short.
  const initials = short.length < 5 && short[0] === key[0] && new RegExp([...short].map(escaped).join(".*")).test(key);
  return short !== key && !initials && title.toLowerCase().startsWith(first.toLowerCase());
}

/** Whether a listing says it's this maker's. */
export const madeBy = (raw: unknown, maker: Maker) => arr(obj(raw).brands).some((b) => makerKey(str(b.name)) === makerKey(maker.name));

export function readRetail(raw: unknown, maker: Maker = NORTH_FACE): RetailItem | null {
  const p = obj(raw), id = str(p.id, 40), offer = storeOffer(p, maker), title = str(p.title, 300), house = maker.store !== undefined;
  if (!/^[\w-]{3,40}$/.test(id) || !offer || !title || !madeBy(p, maker)) return null;
  let name = retailName(title, maker);
  if (name.length < 3) return null;
  const { nowCents, regularCents, inStock, store } = offer;
  const trail = arr(obj(p.category).path).map((c) => str(c.slug)).filter((s) => s !== "apparel-accessories").concat(str(obj(p.category).slug)).join(" ");
  const key = makerKey(maker.name), ownOnly = key in ASKS;
  if (!house && (anothers(p, title, maker) || SHARED[key]?.test(trail) === false)) return null;
  if (ownOnly && !arr(p.offers).some((o) => o.condition === "new" && ownStore(maker.name, str(o.domain).toLowerCase().replace(/^www\./, "")))) return null;

  const variants = obj(p.variants), options = arr(variants.options), chosen = arr(variants.selected);
  const values = (test: (name: string) => boolean) => options.filter((o) => test(str(o.name))).flatMap((o) => arr(o.values)).filter((v) => v.exists === true && str(v.label, 60));
  const seen = new Map<string, string>();
  for (const v of values((n) => COLOR_NAME.test(n))) {
    const label = str(v.label, 60), key = label.toLowerCase().replace(/gray/g, "grey").replace(/[^a-z]+/g, "");
    // A maker's color number says nothing to anyone.
    if (key.length > 2 && !seen.has(key)) seen.set(key, label);
  }
  const choices = [...seen.values()].slice(0, 16), only = str(chosen.find((c) => COLOR_NAME.test(str(c.name)))?.label, 60).replace(/^[\W\d]+$/, "");
  // With nothing to choose from, the listing may still say which color it is.
  // "Slip On - Kiwi" is named for its color, not its model.
  const last = house ? undefined : / [-–] ([\p{L}/ ]+)$/u.exec(name), end = last?.[1] ?? "", tint = last && !MEANS.test(end) && (/shoes?|clothing|glove|hat|sock/.test(JSON.stringify(p.category ?? "")) || [...choices, only].some((c) => c.toLowerCase() === end.toLowerCase())) ? end : "";
  if (last && tint && last.index > 2) name = name.slice(0, last.index);
  // Its own store names each color apart: "Flip 7 Black".
  else if (ownOnly && only && name.toLowerCase().endsWith(` ${only.toLowerCase()}`)) name = name.slice(0, -only.length).trim();
  const colors = choices.length ? choices : only || tint ? [only || tint] : [];

  // A size's stock is counted across every shop that sells the item. It's only this one's when nobody else does.
  const alone = arr(p.offers).length === 1 && !choices.length;
  const found = new Map<string, Availability>(), named = values((n) => SIZE_NAME.test(n)), sized = named.length ? named : values((n) => /^length$/i.test(n));
  for (const v of sized) {
    const size = house ? sizeLabel(str(v.label, 40)) : anySize(str(v.label, 40));
    if (!size) continue;
    const stock: Availability = v.available === "OutOfStock" && !choices.length ? "UNAVAILABLE" : v.available === "InStock" && alone ? "AVAILABLE" : "UNKNOWN";
    found.set(size, stock);
  }
  // "5" beside S, M and L is a length, not a size.
  if ([...found.keys()].some((s) => /^[SML]$/.test(s))) for (const s of [...found.keys()]) if (/^\d/.test(s) && !s.endsWith("X") && !s.endsWith("XL") && !s.endsWith("XS")) found.delete(s);
  // A duffel's price goes by its size, so the listing has to say which one this is.
  const bySize = BY_SIZE.test(trail) || /\bduffel\b/i.test(name) || (!house && BY_SIZE_TOO.test(trail)), size = str(chosen.find((c) => SIZE_NAME.test(str(c.name)))?.label, 20);
  if (bySize && size && !name.toLowerCase().split(/[^a-z0-9.]+/).includes(size.toLowerCase())) name = `${name}, ${size}`;

  const description = str(p.description, 4000), words = `${name} ${Array.isArray(p.key_features) ? p.key_features.map((f) => str(f)).join(" ") : ""}`;
  const type = NAMED.find(([test]) => test.test(name))?.[1] ?? TYPES.find(([test]) => test.test(trail))?.[1], worn = type === "apparel" || type === "footwear";
  // Many titles leave out whose it is, and the listing says so beside them.
  const whose = p.gender === "male" ? "Men's" : p.gender === "female" ? "Women's" : "";
  if (worn && whose && !/\b(?:men's|women's|unisex)\b/i.test(name) && ![...found.keys()].some((s) => s.startsWith("W "))) name = `${whose} ${name}`;
  // A few words that only say what kind of thing it is could be any of a maker's jackets.
  const nameless = !house && !name.replace(/\b(?:wo)?men's\b|\bunisex\b/gi, "").split(/[^\p{L}\d]+/u).some((w) => w.length > 1 && !KIND.test(w));
  const vague = nameless || (bySize ? !size && (house || options.some((o) => SIZE_NAME.test(str(o.name)))) : worn && !found.size);
  const materials = Array.isArray(p.materials) ? p.materials.map((m) => str(m, 80)).filter(Boolean).slice(0, 4).join(", ") : "";

  return {
    id, name, store, regularCents, saleCents: regularCents === null || (nowCents < regularCents && (house || !alike(nowCents, regularCents))) ? nowCents : null, inStock, vague,
    adult: !["kids", "toddler", "infant", "newborn"].includes(str(p.age)) && !KIDS.test(name) && (house || !NOT_GEAR.test(title)),
    sizes: bySize ? [] : [...found].map(([label, availability]) => ({ size: label, availability })).slice(0, 40), colors,
    images: retailPhotos(p).slice(0, 5).map((url) => ({ url, alt: `${maker.name} ${name}${colors.length === 1 ? ` in ${colors[0]}` : ""}` })), description,
    specs: materials ? [{ label: "Materials", value: materials }] : [],
    // The service files other makers' things more finely than their titles do.
    categories: house ? categoriesFor(words, type) : categoriesFor(`${words} ${trail.replace(/-/g, " ")}`, type ?? "equipment"),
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
    ids: items.map((i) => i.id), name: first.name, store: first.store, regularCents: regular.length ? Math.max(...regular) : null,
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

/** How to ask about a maker at first. Many are named for ordinary words ("Arbor", "Contour"), so the gear is named too. */
export const firstSearches = (maker: Maker) =>
  [maker.name, ...(ASKS[makerKey(maker.name)] ?? ["outdoor gear", "men's jacket", "women's jacket", "pants", "men's shoes boots", "women's shoes boots", "skis snowboards", "climbing gear", "bike", "kayak paddle", "camping", "backpack", "hunting fishing"]).map((what) => `${maker.name} ${what}`)];

/** What to ask for next, once the full listings show the kinds of things it makes. */
export function searchesFor(maker: Maker, found: unknown[]): string[] {
  const out: string[] = [];
  for (const raw of found) {
    const p = obj(raw), kind = str(obj(p.category).title, 60).toLowerCase(), trail = arr(obj(p.category).path).map((c) => str(c.slug)).join(" ");
    if (!kind) continue;
    // Clothes and shoes come in two ranges.
    out.push(...(/clothing|shoes|outerwear/.test(trail) ? ["men's", "women's"].map((who) => `${maker.name} ${who} ${kind}`) : [`${maker.name} ${kind}`]));
  }
  return [...new Set(out)];
}
