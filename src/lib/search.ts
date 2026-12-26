import { KINDS, type Kind } from "./kinds";
import { plain, slugify } from "./text";

/** What the search reads. Keywords are in order: what a brand is best known for comes first. */
export interface Findable { name: string; categories: string[]; keywords: string[] }

// ------------------------------------------------------------------ words

/** Enough to make a plural and its singular the same word. "Skis" are a thing and "ski" is what you do, so those stay apart. */
const stem = (w: string) => (w === "skis" || w.length < 4 || w.endsWith("ss") ? w : w.replace(/ies?$/, "y").replace(/(ch|sh|x|ss|zz)es$/, "$1").replace(/s$/, ""));
const wordsIn = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’‘]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem);
/** "Base-layers", "base layer" and "baselayer" are one key. */
const keyOf = (s: string) => wordsIn(s).join("");
const set = (s: string) => new Set(wordsIn(s));

/** Words around the ones that matter. */
const CHATTER = set("a an the for to of in on at and or with my me i im we our your need needs want wants wanna looking look find some something someone stuff thing gear equipment brand brands that this who which what whats where when while make makes making made sell sells selling sold buy buying get getting is are be do does you have has had any all from show can could would should like likes love loves company companies product products item items use used using go going goes gift gifts dad mom husband wife friend keep good great best top nice cool favorite please");
/** True of nearly every brand, so they only count when nothing else was asked. */
const SOFT = set("women womens men mens kids kid child children youth waterproof warm lightweight ultralight insulated winter summer cold hot weather outdoor outdoors heavy small large big adult unisex premium pro quality cheap affordable new quick dry durable technical performance professional portable adjustable");

// ------------------------------------------------------------------ kinds

const key = new Map<Kind, string>(KINDS.map((k) => [k, slugify(k.name)]));
export const kindSlug = (k: Kind) => key.get(k) ?? slugify(k.name);

const byName = new Map(KINDS.map((k) => [k.name, k]));
const saying = new Map<string, Kind[]>();
for (const kind of KINDS) {
  for (const word of new Set([kind.name, ...kind.words.split(",")].map(keyOf))) if (word) saying.set(word, [...(saying.get(word) ?? []), kind]);
}
/** A kind and every broader one it counts as, with how far off each is. What counts as many things says less about each: skis are more skiing than gloves are. */
function upward(kind: Kind, off = 0, seen = new Map<Kind, number>()): Map<Kind, number> {
  if ((seen.get(kind) ?? Infinity) <= off) return seen;
  seen.set(kind, off);
  for (const name of kind.under ?? []) upward(byName.get(name)!, off + 2 * kind.under!.length, seen);
  return seen;
}

/** In front of another word these say what it's for: a "bike jacket" isn't a bike. */
const PURPOSE = new Map([["Bikes", "Cycling"], ["Snowboards", "Snowboarding"], ["Kayaks & canoes", "Paddling"]].map(([thing, use]) => [byName.get(thing)!, byName.get(use)!]));

/** Typed by the owner, with commas or new lines between. Said twice counts once. */
export function readKeywords(typed: string): string[] {
  const seen = new Map<string, string>();
  for (const part of typed.split(/[,;\n]/)) {
    const word = part.replace(/\s+/g, " ").trim().slice(0, 40);
    if (keyOf(word) && !seen.has(keyOf(word))) seen.set(keyOf(word), word);
  }
  return [...seen.values()].slice(0, 30);
}

// ------------------------------------------------------------------ index

interface Entry<B> { brand: B; plain: string; words: string[]; kinds: Map<Kind, number>; /** How much of what it makes is for each category, towards 1. */ share: Map<string, number> }
export interface Index<B> { entries: Entry<B>[]; saying: Map<string, Kind[]>; words: Set<string> }

export function indexBrands<B extends Findable>(brands: B[]): Index<B> {
  // A keyword that isn't in the vocabulary is still found by the words it was typed with.
  const own = new Map(saying);
  const entries = brands.map((brand) => {
    const kinds = new Map<Kind, number>(), share = new Map<string, number>();
    brand.keywords.forEach((word, i) => {
      const k = keyOf(word);
      if (!own.has(k)) own.set(k, [{ name: word, words: "", in: [] }]);
      // "Goggles" is also a way to say bike goggles. A kind's own name means only that kind.
      const itself = own.get(k)!.filter((kind) => keyOf(kind.name) === k), meant = itself.length ? itself : own.get(k)!;
      // A few more on the bottom, so making ten things for camp beats making one.
      for (const place of new Set(meant.flatMap((kind) => kind.in))) share.set(place, (share.get(place) ?? 0) + 1 / (brand.keywords.length + 3));
      // First is worth most, and a broader kind less than the thing itself.
      for (const kind of meant) for (const [wider, off] of upward(kind)) kinds.set(wider, Math.max(kinds.get(wider) ?? 0, 1, 60 - 2 * Math.min(i, 15) - off));
    });
    return { brand, plain: plain(brand.name), words: wordsIn(brand.name), kinds, share };
  });
  const words = new Set([...entries.flatMap((e) => e.words), ...KINDS.flatMap((k) => [k.name, ...k.words.split(",")].flatMap(wordsIn)), ...brands.flatMap((b) => b.keywords.flatMap(wordsIn))]);
  return { entries, saying: own, words };
}

/** How well a brand answers for a kind. 0 is not at all. */
function worth<B extends Findable>(e: Entry<B>, kind: Kind): number {
  const known = e.kinds.get(kind) ?? 0, has = (k: Kind) => typeof k.all === "string" && e.brand.categories.includes(k.all);
  if (has(kind)) return Math.max(known, 20 + 35 * (e.share.get(kind.all as string) ?? 0));
  if (known || !kind.all) return known;
  // With no keywords to go by, a brand's category is the best there is.
  return e.kinds.size === 0 && [...upward(kind).keys()].some(has) ? 10 : 0;
}

// ----------------------------------------------------------------- search

interface Unit { word: string; kinds: Kind[]; exact: boolean; soft: boolean; /** It came after "for": what the thing is for, not the thing. */ use: boolean }

/** One slip away, counting two letters swapped as one. */
function near(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

function read<B>(index: Index<B>, typed: string): Unit[] {
  const raw = wordsIn(typed);
  const words = raw.map((w, i) => {
    if (w.length < 5 || index.words.has(w) || CHATTER.has(w) || SOFT.has(w)) return w;
    const known = [...index.words];
    if (index.saying.has(w) || known.some((k) => k.startsWith(w)) && i === raw.length - 1) return w;
    return known.find((k) => k[0] === w[0] && k.length > 4 && near(w, k)) ?? w;
  });
  const units: Unit[] = [], turn = words.indexOf("for"), add = (u: Omit<Unit, "use">, at: number) => units.push({ ...u, use: turn >= 0 && at > turn });
  for (let i = 0; i < words.length; ) {
    // The longest thing we know a word for: "ski boots" before "ski".
    let n = Math.min(4, words.length - i);
    while (n > 0 && !index.saying.has(words.slice(i, i + n).join(""))) n--;
    const rest = words.slice(i).join(""), word = words[i];
    if (n > 0) {
      add({ word: n === 1 ? word : "", kinds: index.saying.get(words.slice(i, i + n).join(""))!, exact: true, soft: n === 1 && SOFT.has(word) }, i);
      i += n;
    } else if (words.length - i <= 3 && rest.length > 2 && !CHATTER.has(word) && !(words.length - i === 1 && index.entries.some((e) => e.words.includes(word)))) {
      // Still typing: "backp" is on its way to backpacks. The nearest word wins, so it isn't every phrase with "backpacking" in it too.
      const ahead = [...index.saying].filter(([k]) => k.startsWith(rest)), nearest = Math.min(...ahead.map(([k]) => k.length));
      const kinds = new Set(ahead.flatMap(([k, found]) => found.filter((kind) => k.length === nearest || k === keyOf(kind.name)))), last = i === words.length - 1;
      add({ word: last || !kinds.size ? word : "", kinds: [...kinds], exact: false, soft: SOFT.has(word) }, i);
      i = kinds.size ? words.length : i + 1;
    } else {
      if (!CHATTER.has(word)) add({ word, kinds: [], exact: false, soft: SOFT.has(word) }, i);
      i++;
    }
  }
  units.forEach((u, i) => { if (i < units.length - 1) u.kinds = u.kinds.map((k) => PURPOSE.get(k) ?? k); });
  const plainly = units.filter((u) => !u.soft);
  return plainly.length ? plainly : units;
}

function score<B extends Findable>(e: Entry<B>, u: Unit): number {
  let best = 0;
  for (const kind of u.kinds) best = Math.max(best, worth(e, kind));
  if (!u.word) return best;
  // In a name, a word for gear says a little. Any other word is the name.
  if (e.words.includes(u.word)) return u.exact ? Math.max(best + 1, 15) : 90;
  // A word we know is only ever itself: "sup" is a paddleboard, not the start of a name.
  if (!u.exact && u.word.length > 1 && e.words.some((w) => w.startsWith(u.word))) return 70;
  return best;
}

/** The brands that answer what was typed, best first. Ties keep the order they came in. */
export function search<B extends Findable>(index: Index<B>, typed: string): B[] {
  const whole = plain(typed);
  if (!whole) return index.entries.map((e) => e.brand);
  const all = read(index, typed), said = new Set(wordsIn(typed)), exact = all.length === 1 && all[0].exact;

  // Something no brand here has anything to do with can't narrow the list.
  const units = all.filter((u) => index.entries.some((e) => score(e, u) > 0));
  const scored = (use: Unit[]) => {
    const found = new Map<Entry<B>, number>();
    if (use.length) for (const e of index.entries) {
      const each = use.map((u) => score(e, u));
      if (each.every(Boolean)) found.set(e, each.reduce((a, b) => a + b, 0) / use.length);
    }
    return found;
  };
  const named = (e: Entry<B>) => e.words.every((w) => said.has(w));

  let found = scored(units);
  // Half of what was asked for is a name we don't have. Only a brand whose whole name was typed is an answer.
  if (units.length < all.length && !units.some((u) => u.kinds.length)) found = new Map([...found].filter(([e]) => named(e)));
  // Nobody does all of it: the brand that was named, or what was being looked for without what it's for.
  if (!found.size && units.length > 1) {
    found = new Map(index.entries.filter(named).map((e) => [e, 90]));
    const things = units.filter((u) => u.kinds.some((k) => !k.all));
    if (!found.size) found = scored(things);
    // "A roof rack for skis" is a rack. "Trekking pole tent" is a tent.
    const pool = things.length ? things : units, main = pool.filter((u) => !u.use);
    if (!found.size) found = scored((main.length ? main : pool).slice(-1));
  }
  // And the name itself, however it's written.
  for (const e of index.entries) {
    const bonus = e.plain === whole ? 1000 : exact ? 0 : e.plain.startsWith(whole) && whole.length > 1 ? 500 : whole.length > 3 && e.plain.includes(whole) ? 300 : 0;
    if (bonus) found.set(e, bonus + (found.get(e) ?? 0));
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([e]) => e.brand);
}

// ----------------------------------------------------------------- browse

/** What to offer inside a category: the things at least two of its brands make, commonest first. */
export function kindsIn<B extends Findable>(index: Index<B>, category: string, most = 14): Kind[] {
  const brands = index.entries.filter((e) => e.brand.categories.includes(category));
  return KINDS.filter((k) => !k.all && (k.in as readonly string[]).includes(category))
    .map((kind) => ({ kind, n: brands.filter((e) => e.kinds.has(kind)).length }))
    .filter(({ n }) => n > 1)
    .sort((a, b) => b.n - a.n)
    .slice(0, most)
    .map(({ kind }) => kind);
}

/** The brands that make a kind of thing, best known for it first. */
export function making<B extends Findable>(index: Index<B>, slug: string): B[] {
  const kind = KINDS.find((k) => kindSlug(k) === slug);
  return kind ? index.entries.map((e) => [e.brand, worth(e, kind)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([b]) => b) : [];
}
