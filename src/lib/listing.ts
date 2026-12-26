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
  const found: { cents: number; kind: "retail" | "yours" | ""; at: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(/\$\s?(\d[\d,]*(?:\.\d{2})?)/g)) {
    const at = m.index, before = text.slice(Math.max(last, at - 40), at).split("\n").slice(-2).join("\n");
    last = at + m[0].length;
    const cents = parseMoney(m[1]);
    if (!cents || OTHER_BEFORE.test(before) || OTHER_AFTER.test(text.slice(last, last + 14))) continue;
    found.push({ cents, kind: RETAIL.test(before) ? "retail" : YOURS.test(before) ? "yours" : "", at });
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
const NOT_A_NAME = /^(?:home|shop|menu|search|cart|sign (?:in|out)|new|sale|giftable|free shipping|in stock|sold out|add to cart|quick view|details|description|overview|reviews?|price|share|back|brands?|deals?|favorites?)$/i;

export function readListing(input: string, brands: string[]): Listing {
  const text = input.slice(0, 20_000).replace(/\r/g, ""), { msrpCents, priceCents, at } = prices(text);
  const known = new Map(brands.map((b) => [brandKey(b), b]));
  let brand = "", name = "";
  // The name sits just above the first price, with the brand on its own line around it or in front of it.
  const above = (at < 0 ? text.split("\n").slice(0, 3).join("\n") : text.slice(0, at)).split("\n").map((l) => l.trim()).slice(at < 0 ? 0 : -9);
  for (const line of above.reverse()) {
    const own = known.get(brandKey(line));
    if (own) { brand ||= own; if (name) break; continue; }
    if (name || line.length < 4 || line.length > 120 || line.includes("$") || !/[a-z]{3}/i.test(line) || NOT_A_NAME.test(line)) continue;
    if (RETAIL.test(line) && line.split(/\s+/).length < 3 || /^(?:your|pro|expert|member) price/i.test(line) || /^[\d.,\s()/]*(?:reviews?|ratings?|stars?)?$/i.test(line) || /\d\s*(?:reviews?|ratings?|stars?)\b/i.test(line)) continue;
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
