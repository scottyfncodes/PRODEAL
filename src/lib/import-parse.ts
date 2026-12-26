import { parseMoney, parsePercent } from "./money";
import { brandKey, safeUrl, throughDay } from "./text";

/**
 * Reads a catalog file: CSV, JSON, or a pasted list of brand names. Pure: it
 * never touches the database, so the preview and the import see the same thing.
 */

export type ImportKind = "brands" | "products";

export interface Issue { row: number; message: string }

export interface BrandRow {
  /** Where it was in the list, for messages. */
  row: number;
  name: string;
  websiteUrl: string | null;
  minBps: number | null;
  maxBps: number | null;
  confirmed: boolean;
  exclusions: string;
  /** A friends-and-family event's own rate, and when it ends. */
  giftBps: number | null;
  giftUntil: Date | null;
}

export interface ProductRow {
  row: number;
  externalId: string | null;
  brand: string;
  name: string;
  msrpCents: number;
  priceCents: number | null;
  bps: number | null;
  confirmed: boolean;
  url: string | null;
  /** Its page at the program, which only the owner sees. */
  offerUrl: string | null;
  /** Marked giftable at the program. Null when the list doesn't say. */
  giftable: boolean | null;
  /** When the price ends. */
  until: Date | null;
  images: string[];
  sizes: string[];
  colors: string[];
  categories: string[];
  description: string;
}

export interface Parsed {
  brands: BrandRow[];
  products: ProductRow[];
  issues: Issue[];
}

export const MAX_ROWS = 5000;

/** RFC 4180, plus tabs so a paste from a spreadsheet works. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const head = src.slice(0, src.search(/\r|\n/) < 0 ? undefined : src.search(/\r|\n/));
  const sep = head.includes("\t") && !head.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const ALIASES: Record<string, string> = {
  brand_name: "brand", brandname: "brand", manufacturer: "brand",
  product: "name", product_name: "name", title: "name",
  retail: "msrp", retail_price: "msrp", list_price: "msrp",
  your_price: "price", pro_price: "price", sale_price: "price",
  percent_off: "discount", discount_percent: "discount", discount_min: "discount",
  link: "url", product_url: "url", website: "url", website_url: "url",
  image: "images", image_url: "images", image_urls: "images",
  size: "sizes", color: "colors", colour: "colors", colours: "colors",
  category: "categories", activity: "categories", activities: "categories",
  id: "external_id", sku: "external_id", verified: "confirmed",
  gift: "giftable", friends_and_family: "event_discount", friends_family: "event_discount", ff_discount: "event_discount", ff_until: "event_until",
  good_through: "until", ends: "until", expires: "until", expiration: "until",
};
const column = (h: string) => {
  const k = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return ALIASES[k] ?? k;
};

type Row = Record<string, string>;

/** Rows as plain text fields, with the line each came from. */
function readRows(text: string, kind: ImportKind): { rows: { at: number; row: Row }[]; error?: string } {
  const trimmed = text.trim();
  if (!trimmed) return { rows: [], error: "The file is empty." };

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let data: unknown;
    try { data = JSON.parse(trimmed); } catch { return { rows: [], error: "This looks like JSON, but it can't be read. Check for a missing comma or bracket." }; }
    const list = Array.isArray(data) ? data : ((data as Record<string, unknown>)[kind] ?? null);
    if (!Array.isArray(list)) return { rows: [], error: `Expected a list, or an object with a "${kind}" list.` };
    return {
      rows: list.map((item, i) => {
        const row: Row = {};
        if (typeof item === "string") row[kind === "brands" ? "brand" : "name"] = item;
        else if (item && typeof item === "object") {
          for (const [k, v] of Object.entries(item)) {
            if (v === null || v === undefined) continue;
            row[column(k)] = Array.isArray(v) ? v.join("|") : String(v);
          }
        }
        return { at: i + 1, row };
      }),
    };
  }

  const table = parseCsv(trimmed);
  const header = table[0].map(column);
  const known = header.includes("brand") || (kind === "brands" && header.includes("name"));
  if (kind === "brands" && !known) {
    // No header row: a pasted list of names, one per line.
    return { rows: trimmed.split(/\r\n|\r|\n/).map((line, i) => ({ at: i + 1, row: { brand: line.trim() } })).filter((r) => r.row.brand) };
  }
  if (!known) return { rows: [], error: "The first row needs column names. At minimum: brand, name, msrp." };
  return { rows: table.slice(1).map((cells, i) => ({ at: i + 2, row: Object.fromEntries(header.map((h, c) => [h, (cells[c] ?? "").trim()])) })) };
}

const split = (s: string | undefined) => [...new Set((s ?? "").split("|").map((x) => x.trim()).filter(Boolean))].slice(0, 60);
const yes = (s: string | undefined) => /^(1|true|yes|y|confirmed|giftable)$/i.test((s ?? "").trim());

export function parseImport(text: string, kind: ImportKind): Parsed {
  const out: Parsed = { brands: [], products: [], issues: [] };
  const { rows, error } = readRows(text, kind);
  if (error) { out.issues.push({ row: 0, message: error }); return out; }
  if (rows.length > MAX_ROWS) { out.issues.push({ row: 0, message: `That's ${rows.length.toLocaleString("en-US")} rows. Import up to ${MAX_ROWS.toLocaleString("en-US")} at a time.` }); return out; }

  const seen = new Set<string>();
  for (const { at, row } of rows) {
    const issue = (message: string) => out.issues.push({ row: at, message });
    const rate = (key: string): number | null | undefined => {
      if (!row[key]) return null;
      const bps = parsePercent(row[key]);
      if (bps === null) { issue(`"${row[key]}" is not a discount. Use a percentage such as 40%.`); return undefined; }
      return bps;
    };
    const date = (key: string): Date | null | undefined => {
      if (!row[key]) return null;
      const d = throughDay(row[key]);
      if (!d) { issue(`"${row[key]}" is not a date. Use one such as 2027-01-31.`); return undefined; }
      return d;
    };
    const url = row.url ? safeUrl(row.url) : null;
    if (row.url && !url) issue(`The link "${row.url.slice(0, 60)}" isn't a web address, so it was left out.`);

    if (kind === "brands") {
      const name = (row.brand || row.name || "").slice(0, 80);
      const key = brandKey(name);
      if (!key) { issue("No brand name."); continue; }
      if (seen.has(key)) { issue(`${name} is listed more than once. The first one is used.`); continue; }
      const a = rate("discount"), b = rate("discount_max");
      const giftBps = rate("event_discount"), giftUntil = date("event_until");
      if (a === undefined || b === undefined || giftBps === undefined || giftUntil === undefined) continue;
      if (giftBps !== null && !giftUntil) { issue(`${name}: an event needs its last day.`); continue; }
      seen.add(key);
      const [min, max] = a !== null && b !== null && b < a ? [b, a] : [a, b];
      out.brands.push({ row: at, giftBps, giftUntil, name, websiteUrl: url, minBps: min ?? max, maxBps: max !== null && max !== min ? max : null, confirmed: yes(row.confirmed), exclusions: (row.exclusions ?? "").slice(0, 500) });
      continue;
    }

    const brand = (row.brand ?? "").slice(0, 80), name = (row.name ?? "").slice(0, 160);
    if (!brandKey(brand) || !name) { issue("Needs both a brand and a name."); continue; }
    const msrp = parseMoney(row.msrp ?? "");
    if (!msrp) { issue(`${name}: "${row.msrp ?? ""}" is not a retail price.`); continue; }
    const price = row.price ? parseMoney(row.price) : null;
    if (row.price && price === null) { issue(`${name}: "${row.price}" is not a price.`); continue; }
    if (price !== null && price > msrp) { issue(`${name}: the price is higher than retail.`); continue; }
    const bps = rate("discount");
    const ends = date("until");
    if (bps === undefined || ends === undefined) continue;
    const externalId = row.external_id ? row.external_id.slice(0, 120) : null;
    const key = externalId ?? `${brandKey(brand)}/${name.toLowerCase()}`;
    if (seen.has(key)) { issue(`${name} is listed more than once. The first one is used.`); continue; }
    seen.add(key);
    const images = split(row.images).map(safeUrl);
    if (images.includes(null)) issue(`${name}: an image link wasn't a web address, so it was left out.`);
    out.products.push({
      row: at, offerUrl: null, giftable: row.giftable ? yes(row.giftable) : null, until: ends,
      externalId, brand, name, msrpCents: msrp, priceCents: price, bps, confirmed: yes(row.confirmed), url,
      // Pictures must be https: the app is, and browsers block anything else on it.
      images: images.filter((u): u is string => u !== null && u.startsWith("https:")),
      sizes: split(row.sizes), colors: split(row.colors), categories: split(row.categories), description: (row.description ?? "").slice(0, 4000),
    });
  }
  return out;
}
