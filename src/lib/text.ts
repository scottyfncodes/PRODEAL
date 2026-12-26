export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’.]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * How one brand listed two ways is recognised: "Arc'teryx", "ARCTERYX" and
 * "Arc’teryx Equipment Inc." all become "arcteryx". "The North Face" and
 * "North Face" match too.
 */
export function brandKey(name: string): string {
  const base = slugify(name).split("-").filter(Boolean);
  const drop = new Set(["inc", "llc", "ltd", "co", "company", "corp", "equipment", "usa", "the"]);
  const kept = base.filter((w) => !drop.has(w));
  return (kept.length ? kept : base).join("");
}

/** A name as it's searched for: "North-Ridge", "north ridge" and "northridge" are the same. */
export const plain = (s: string) => s.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

/** Only web links are ever stored or rendered as links. */
export function safeUrl(input: string): string | null {
  const text = input.trim();
  if (!text || text.length > 2000) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".") || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * A readable name guessed from a product link's own words, with no request to
 * the retailer: ".../p/mens-1996-retro-jacket-NF0A3C8D" gives "Mens 1996 Retro Jacket".
 */
export function titleFromUrl(url: string): string {
  let segments: string[];
  try {
    segments = new URL(url).pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return "";
  }
  const best = segments
    .map((s) => s.replace(/\.(html?|aspx?|php)$/i, "").split(/[-_+\s]+/).filter((w) => w && !(/\d/.test(w) && /[a-z]/i.test(w) && w.length > 5) && !/^\d{5,}$/.test(w)))
    .filter((w) => w.length >= 2)
    .sort((a, b) => b.length - a.length)[0];
  if (!best) return "";
  return best.map((w) => (w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w)).join(" ").slice(0, 120);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Denver" });
export const day = (d: Date) => dateFmt.format(d);
const shortFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Denver" });
export const dayShort = (d: Date) => shortFmt.format(d);

/** How long ago, while that's still the useful way to say it. After a day, the date. */
export function ago(d: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  return minutes < 24 * 60 ? `${plural(Math.floor(minutes / 60), "hour")} ago` : day(d);
}

/** Whether a link is on a brand's own site: "us.brand.com/x" belongs to "www.brand.com". */
export function sameSite(url: string, site: string): boolean {
  const a = hostOf(url), b = hostOf(site);
  return Boolean(a && b) && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));
}
