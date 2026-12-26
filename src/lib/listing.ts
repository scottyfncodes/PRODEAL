import { parseMoney } from "./money";
import { brandKey } from "./text";

/**
 * Reads the text of a product page the owner copied from their own account, to
 * save typing. It fills a form a person then checks, so anything it can't tell
 * for certain is left out rather than guessed.
 */
export interface Listing {
  brand: string;
  name: string;
  msrpCents: number | null;
  priceCents: number | null;
  sizes: string[];
}

/** One item from a page of many. The owner looks each one over before it's saved. */
export interface PageItem extends Listing {
  /** Marked sold out. "maybe" when the mark sits between two items. */
  soldOut: boolean | "maybe";
}

/** "The North Face Mens 1996 Jacket" split into a brand on file and the rest, when one matches. */
export function splitBrand(title: string, brands: string[]): { brand: string; name: string } {
  const words = title.trim().split(/\s+/), known = new Map(brands.map((b) => [brandKey(b), b]));
  for (let n = Math.min(4, words.length); n > 0; n--) {
    const brand = known.get(brandKey(words.slice(0, n).join(" ")));
    if (brand) return { brand, name: words.slice(n).join(" ") };
  }
  return { brand: "", name: title.trim() };
}

const RETAIL = /\b(msrp|retail|list price|list|reg|regular|regularly|original|originally|orig|was|compare at)\b/i;
const YOURS = /\b(your|pro|expert|member|deal|now|sale|insider)\b/i;
/** Amounts that aren't the item's price: "Save $60", "$8 shipping", "orders over $99". */
const OTHER_BEFORE = /\b(save|saved|saving|savings|shipping|ship|over|above|spend|earn|under|from|credit|tax|fee|minimum|coupon)\b[^$]*$/i;
const OTHER_AFTER = /^\s*(off\b|shipping|credit|or more|\+|per month|\/mo)/i;

function prices(text: string): { msrpCents: number | null; priceCents: number | null; at: number } {
  const none = { msrpCents: null, priceCents: null, at: -1 };
  const found: { cents: number; kind: "retail" | "yours" | ""; at: number; end: number }[] = [];
  let last = 0, prior = -1;
  for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d{2})?)/g)) {
    const at = m.index, before = text.slice(Math.max(last, at - 40), at).split("\n").slice(-2).join("\n");
    // "$120 - $140" is a range, which says neither price.
    const range = prior >= 0 && /^\s*(?:-|\u2013|\u2014|to)\s*$/i.test(text.slice(prior, at));
    if (range && found.at(-1)?.end === prior) found.pop();
    last = prior = at + m[0].length;
    if (range) continue;
    const cents = parseMoney(m[1]);
    if (!cents || OTHER_BEFORE.test(before) || OTHER_AFTER.test(text.slice(last, last + 14))) continue;
    found.push({ cents, kind: RETAIL.test(before) ? "retail" : YOURS.test(before) ? "yours" : "", at, end: last });
  }
  if (!found.length) return none;
  const one = (kind: string) => { const all = new Set(found.filter((f) => f.kind === kind).map((f) => f.cents)); return all.size === 1 ? [...all][0] : null; };
  const distinct = [...new Set(found.map((f) => f.cents))].sort((a, b) => b - a), at = found[0].at;
  // Exactly two prices on the page can only be retail and the member's, whatever they're called.
  if (distinct.length === 2) return { msrpCents: distinct[0], priceCents: distinct[1], at };
  const msrpCents = one("retail"), priceCents = one("yours");
  return msrpCents !== null && priceCents !== null && priceCents > msrpCents ? { ...none, at } : { msrpCents, priceCents, at };
}

const SIZE = /^(?:xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|one size|os|\d{1,2}(?:\.5)?)$/i;
const NOT_A_NAME = /^(?:home|shop|menu|search|cart|sign (?:in|out)|new|sale|giftable|free shipping|in stock|sold out|add to cart|quick view|details|description|overview|reviews?|price|share|back|brands?|deals?|favorites?|new arrivals?|best sellers?|limited|clearance|low stock|out of stock|unavailable|compare|see (?:details|more|options)|view (?:details|item|product|all)|shop now|buy now|wish ?list|save|save for later|more colors?|select options)$/i;
const SOLD_OUT = /^(?:sold out|out of stock|unavailable|currently unavailable|not available)[.!]?$/i;

/** Whether a line could be what an item is called. */
function couldName(line: string): boolean {
  if (line.length < 4 || line.length > 120 || line.includes("$") || !/[a-z]{3}/i.test(line) || NOT_A_NAME.test(line)) return false;
  if (/^(?:your|pro|expert|member|sale|deal) price/i.test(line) || (RETAIL.test(line) && line.split(/\s+/).length < 3)) return false;
  if (/^(?:you save|save|saving|up to|extra|free|only|ends|\d+\s*%|\+?\d+ (?:more|colors?|sizes?|left|options?))\b/i.test(line)) return false;
  return !/^[\d.,\s()/]*(?:reviews?|ratings?|stars?)?$/i.test(line) && !/\d\s*(?:reviews?|ratings?|stars?)\b/i.test(line);
}

export function readListing(input: string, brands: string[]): Listing {
  const text = input.slice(0, 20_000).replace(/\r/g, ""), { msrpCents, priceCents, at } = prices(text);
  const known = new Map(brands.map((b) => [brandKey(b), b]));
  let brand = "", name = "";
  // The name sits just above the first price, with the brand on its own line around it or in front of it.
  const above = (at < 0 ? text.split("\n").slice(0, 3).join("\n") : text.slice(0, at)).split("\n").map((l) => l.trim()).slice(at < 0 ? 0 : -9);
  for (const line of above.reverse()) {
    const own = known.get(brandKey(line));
    if (own) { brand ||= own; if (name) break; continue; }
    if (name || !couldName(line)) continue;
    const split = splitBrand(line, brands);
    name = split.name;
    if (split.brand) { brand = split.brand; break; }
  }
  const lines = text.split("\n").map((l) => l.trim()), start = lines.findIndex((l) => /^(?:select (?:a )?)?sizes?\b/i.test(l)), sizes: string[] = [];
  if (start >= 0) {
    const first = lines[start].replace(/^(?:select (?:a )?)?sizes?\s*:?/i, "").trim();
    for (const line of [first, ...lines.slice(start + 1, start + 30)]) {
      if (!line) continue;
      const parts = SIZE.test(line) ? [line] : line.split(/[\s,/|]+/);
      if (!parts.every((p) => SIZE.test(p))) break;
      sizes.push(...parts.map((p) => p.toUpperCase()));
    }
  }
  return { brand, name, msrpCents, priceCents, sizes: [...new Set(sizes)] };
}

/**
 * Reads a whole page of items: a brand's page, search results or a sale. Each
 * item ends with its prices, so the lines between one item's prices and the
 * next one's belong to the next.
 */
export function readPage(input: string, brands: string[]): PageItem[] {
  const lines = input.slice(0, 400_000).replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const known = new Map(brands.map((b) => [brandKey(b), b]));
  const priced = (l: string) => /\$\s?\d/.test(l) && prices(l).at >= 0;
  const parts: { head: string[]; body: string[] }[] = [];
  let head: string[] = [], body: string[] = [];
  for (const line of lines) {
    if (priced(line)) {
      // "Wool Hat $40 $22" carries its name in front of its price.
      const name = line.slice(0, line.indexOf("$")).trim();
      if (body.length && couldName(name) && !RETAIL.test(name) && !YOURS.test(name)) { parts.push({ head, body }); head = []; body = []; }
      body.push(line);
    } else if (body.length && (couldName(line) || known.has(brandKey(line)))) {
      parts.push({ head, body }); head = [line]; body = [];
    } else if (body.length) body.push(line);
    else head.push(line);
  }
  if (body.length) parts.push({ head, body });

  // A line that sits over the names again and again is the brand, on file or not.
  const over = new Map<string, number>();
  const items = parts.slice(0, 400).map(({ head, body }) => {
    const l = readListing([...head.slice(-12), ...body].join("\n"), brands), at = head.findLastIndex((h) => h.endsWith(l.name) && l.name !== "");
    const above = !l.brand && at > 0 && couldName(head[at - 1]) && head[at - 1].split(" ").length <= 4 ? head[at - 1] : "";
    if (above) over.set(above, (over.get(above) ?? 0) + 1);
    return { l, above, inside: head.slice(at + 1).some((h) => SOLD_OUT.test(h)), before: head.slice(0, Math.max(at, 0)).some((h) => SOLD_OUT.test(h)), after: body.some((h) => SOLD_OUT.test(h)) };
  });
  const seen = new Set<string>();
  return items.flatMap(({ l, above, inside, before, after }, i) => {
    const brand = l.brand || ((over.get(above) ?? 0) > 1 ? above : ""), key = `${brandKey(brand)}/${l.name.toLowerCase()}`;
    if (!l.name || (l.msrpCents === null && l.priceCents === null) || seen.has(key)) return [];
    seen.add(key);
    // After one item's prices and above the next one's name, a mark could be either's.
    const maybe = (after && i < items.length - 1) || (before && i > 0);
    return [{ ...l, brand, sizes: [], soldOut: inside || (after && i === items.length - 1) || (before && i === 0) ? true : maybe ? "maybe" as const : false }];
  });
}
