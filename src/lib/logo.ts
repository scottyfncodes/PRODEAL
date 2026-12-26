import "server-only";
import sharp from "sharp";
import { brandKey, hostOf, safeUrl, slugify } from "./text";

/**
 * Finds a brand's logo on its own public home page, when the owner asks for it.
 * One page is read, never a catalog or anything behind a sign-in, and the owner
 * looks over what came back.
 */

const LIMIT = 3_000_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; PRODEAL)", accept: "text/html,image/svg+xml,image/*;q=0.9,*/*;q=0.5" };

/** Only ordinary public web addresses, checked again after every redirect. */
const isPublic = (url: string) => /^https:$/.test(new URL(url).protocol) && /\.[a-z]{2,}$/i.test(new URL(url).hostname) && !/\.(local|internal|localhost)$/i.test(new URL(url).hostname);

async function read(start: string, whole = true): Promise<{ bytes: Buffer; url: string } | null> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    if (!isPublic(url)) return null;
    const res = await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(8000) });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = new URL(next, url).toString(); continue; }
    if (!res.ok || !res.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) { chunks.push(chunk); if ((size += chunk.length) > LIMIT) { if (whole) return null; break; } }
    return { bytes: Buffer.concat(chunks), url };
  }
  return null;
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(1).find(Boolean)?.replace(/&amp;/g, "&") ?? "";
const letters = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Logos that sit on a brand's page without being the brand's. */
const NOT_THEIRS = /visa|mastercard|amex|paypal|klarna|afterpay|affirm|payment|planet|b-?corp|trustpilot|badge|award|review|partner|sponsor|facebook|instagram/i;
/** "/", "/us/", "/en-us", "/us/en/home.html": the front page, in whatever language. */
const isFront = (url: URL) => /^(?:\/(?:[a-z]{2}|[a-z]{2}[-_][a-z]{2}|home|index)(?:\.[a-z]+)?)*\/?$/i.test(url.pathname);

/** Whether the page belongs to the brand, and not to a parent company or a distributor. */
export function isTheirs(name: string, page: string, html: string): boolean {
  const host = letters(new URL(page).hostname.replace(/^www\./, "").replace(/\.[a-z]+$/, ""));
  if (host.includes(brandKey(name)) || slugify(name).split("-").some((w) => w.length > 2 && host.includes(w))) return true;
  return isFront(new URL(page)) && letters(/<title[^>]*>([^<]*)/i.exec(html)?.[1] ?? "").includes(brandKey(name));
}

/** Some sites answer a visitor they don't know with a holding page instead of their own. */
const WAITING_ROOM = /<title[^>]*>\s*(?:just a moment|one moment|attention required|access denied|security check|robot)/i;

/** Whether the page speaks of the brand at all. A parked or resold address usually doesn't. */
export function speaksOf(name: string, html: string): boolean {
  if (/domain (?:name )?(?:is |may be )?for sale|buy this domain|parked free/i.test(html)) return false;
  const page = letters(html);
  return page.includes(brandKey(name)) || slugify(name).split("-").every((w) => page.includes(w));
}

/** A logo drawn right into the page, made into a file of its own. Null for a small icon, or a drawing kept elsewhere. */
function drawing(svg: string): string | null {
  const root = /^<svg\b[^>]*>/i.exec(svg)?.[0] ?? "";
  const [, , boxW, boxH] = attr(root, "viewBox").trim().split(/[\s,]+/).map(Number);
  const w = boxW || parseFloat(attr(root, "width")), h = boxH || parseFloat(attr(root, "height"));
  if (!(w > 0 && h > 0) || (Math.max(w, h) <= 48 && w / h < 1.4) || /<use\b/i.test(svg)) return null;
  const scale = 1000 / Math.max(w, h), box = attr(root, "viewBox") || `0 0 ${w} ${h}`, fill = attr(root, "fill");
  const body = svg.slice(root.length).replace(/<(title|desc|script|foreignObject)\b[\s\S]*?<\/\1>/gi, "").replace(/&nbsp;/g, " ");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box}" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}"${fill ? ` fill="${fill}"` : ""}>${body}`;
}

/** Stores serve a thumbnail unless asked for more. */
const larger = (href: string) => (/\/cdn\/shop\/|cdn\.shopify\.com/.test(href) ? href.replace(/_\d*x\d*(?:@\dx)?(?=\.[a-z]+(?:\?|$))/i, "").replace(/([?&])width=\d+/, "$1width=800").replace(/&height=\d+/, "") : href);

/** Where a page keeps the brand's logo, surest first: a link to a picture, or a drawing in the page itself. */
export function logoLinks(html: string, page: string, name: string): string[] {
  const theirs = isTheirs(name, page, html), found: string[] = [];
  const add = (href: string) => { try { if (href && !href.startsWith("data:")) found.push(larger(new URL(href, page).toString())); } catch { /* not an address */ } };
  const source = (tag: string) => { const src = attr(tag, "src"); return src && !src.startsWith("data:") ? src : attr(tag, "data-src") || attr(tag, "srcset").split(/\s/)[0]; };
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => ({ href: source(tag), says: `${attr(tag, "class")} ${attr(tag, "alt")} ${attr(tag, "id")} ${source(tag)}` })).filter((i) => !NOT_THEIRS.test(i.says));
  if (theirs) {
    // The picture that links home is the logo on nearly every site.
    for (const [link] of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
      const href = attr(link.slice(0, link.indexOf(">") + 1), "href");
      if (!href || href.startsWith("#") || !URL.canParse(href, page)) continue;
      const to = new URL(href, page);
      if (hostOf(to.toString()) !== hostOf(page) || !isFront(to) || to.hash) continue;
      const svg = /<svg\b[\s\S]*?<\/svg>/i.exec(link)?.[0], drawn = svg && drawing(svg);
      if (drawn) found.push(drawn);
      for (const [tag] of link.matchAll(/<img\b[^>]*>/gi)) if (!NOT_THEIRS.test(tag)) add(source(tag));
    }
    // The record a site keeps for search engines names its logo outright.
    for (const m of html.matchAll(/"logo"\s*:\s*(?:\{[^{}]*?"url"\s*:\s*)?"((?:[^"\\]|\\.)+)"/g)) add(m[1].replace(/\\u002f/gi, "/").replace(/\\\//g, "/"));
  }
  for (const i of images) if (/logo/i.test(i.says) && letters(i.says).includes(brandKey(name))) add(i.href);
  if (theirs) {
    const top = /<header\b[\s\S]*?<\/header>/i.exec(html)?.[0] ?? "";
    for (const i of images) if (/logo/i.test(i.says) && i.href && top.replace(/&amp;/g, "&").includes(i.href)) add(i.href);
  }
  return [...new Set(found)].slice(0, 6);
}

const PALE = 215, INK = [35, 38, 31];

export interface Logo { data: Buffer; width: number; height: number }

/** Trims the empty edge, keeps transparency, and stores nothing bigger than the page needs. */
export async function toLogo(bytes: Buffer): Promise<Logo | null> {
  const { format, width = 0, height = 0 } = await sharp(bytes, { limitInputPixels: 60_000_000 }).metadata();
  if (!format || !["jpeg", "png", "webp", "avif", "heif", "gif", "svg"].includes(format)) return null;
  const vector = format === "svg";
  if (!vector && Math.max(width, height) < 96) return null;
  const image = sharp(bytes, { limitInputPixels: 60_000_000, ...(vector ? { density: Math.min(4800, Math.max(72, Math.round((72 * 1600) / Math.max(width, height, 1)))) } : {}) }).rotate().ensureAlpha();
  // Only bare paper is trimmed. A block of color behind a logo is part of it.
  const corner = await image.clone().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  const bare = corner[3] < 128 || Math.min(corner[0], corner[1], corner[2]) >= PALE;
  const { data, info } = await (bare ? image.trim({ threshold: 12 }) : image).resize(800, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * Makes a logo fit to print on paper. One drawn in white for a dark header has its white parts
 * put in ink, as brands do themselves. `boxed` is a logo on a block of its own color.
 * Null when nothing would show.
 */
export async function forPaper(logo: Logo): Promise<{ logo: Logo; boxed: boolean } | null> {
  const { data: px, info } = await sharp(logo.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, all = w * h;
  const seen = (i: number) => px[i * 4 + 3] > 127, pale = (i: number) => Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) >= PALE;
  let shown = 0, dark = 0, edge = 0, paleEdge = 0;
  for (let i = 0; i < all; i++) {
    if (!seen(i)) continue;
    shown++;
    if (!pale(i)) dark++;
    const x = i % w;
    if ((x > 0 && !seen(i - 1)) || (x < w - 1 && !seen(i + 1)) || (i >= w && !seen(i - w)) || (i < all - w && !seen(i + w))) { edge++; if (pale(i)) paleEdge++; }
  }
  if (shown < all * 0.01) return null;
  if (shown > all * 0.97) return dark < all * 0.005 ? null : { logo, boxed: [0, w - 1, all - w, all - 1].filter(pale).length < 3 };
  if (paleEdge <= edge / 2) return dark < shown * 0.02 ? null : { logo, boxed: false };
  for (let i = 0; i < all; i++) if (pale(i)) for (let c = 0; c < 3; c++) px[i * 4 + c] = INK[c];
  return { logo: { ...logo, data: await sharp(px, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toBuffer() }, boxed: false };
}

/** Why there's no logo: the site didn't answer, it isn't about this brand, or it shows none that can be read. */
export type Missing = "away" | "other" | "none";

export async function findLogo(site: string, name: string): Promise<Logo | Missing> {
  const start = safeUrl(site), until = Date.now() + 20_000;
  if (!start) return "away";
  const page = await read(start.replace(/^http:/, "https:"), false).catch(() => null);
  if (!page) return "away";
  const html = page.bytes.toString("utf8");
  if (WAITING_ROOM.test(html)) return "away";
  if (!speaksOf(name, html)) return "other";
  let second: Logo | null = null;
  for (const found of logoLinks(html, page.url, name)) {
    if (Date.now() > until) break;
    try {
      const bytes = found.startsWith("<svg") ? Buffer.from(found) : (await read(found))?.bytes;
      const logo = bytes && (await toLogo(bytes)), fit = logo && (await forPaper(logo));
      if (fit && !fit.boxed) return fit.logo;
      second ??= fit?.logo ?? null;
    } catch { /* not a picture after all: try the next */ }
  }
  return second ?? "none";
}
