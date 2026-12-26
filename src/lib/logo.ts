import "server-only";
import sharp from "sharp";
import { hostOf, safeUrl } from "./text";

/**
 * Finds a brand's logo on its own public home page, when the owner asks for it.
 * One page is read, never a catalog or anything behind a sign-in, and the owner
 * sees the result before it's saved.
 */

const LIMIT = 3_000_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; PRODEAL)", accept: "text/html,image/svg+xml,image/*;q=0.9,*/*;q=0.5" };

/** Only ordinary public web addresses, checked again after every redirect. */
const isPublic = (url: string) => /^https:$/.test(new URL(url).protocol) && /\.[a-z]{2,}$/i.test(new URL(url).hostname) && !/\.(local|internal|localhost)$/i.test(new URL(url).hostname);

async function read(start: string): Promise<{ bytes: Buffer; url: string } | null> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    if (!isPublic(url)) return null;
    const res = await fetch(url, { headers: HEADERS, redirect: "manual", signal: AbortSignal.timeout(8000) });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = new URL(next, url).toString(); continue; }
    if (!res.ok || !res.body) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) { chunks.push(chunk); if ((size += chunk.length) > LIMIT) return null; }
    return { bytes: Buffer.concat(chunks), url };
  }
  return null;
}

/** Where a home page keeps its logo, likeliest first. */
export function logoLinks(html: string, page: string): string[] {
  const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag)?.[1]?.replace(/&amp;/g, "&") ?? "";
  const found: string[] = [];
  // The schema.org record a site keeps for search engines names its logo outright.
  for (const m of html.matchAll(/"logo"\s*:\s*(?:\{[^{}]*?"url"\s*:\s*)?"((?:[^"\\]|\\.)+)"/g)) found.push(m[1].replace(/\\u002f/gi, "/").replace(/\\\//g, "/"));
  for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) if (/logo/i.test(`${attr(tag, "class")} ${attr(tag, "alt")} ${attr(tag, "src")} ${attr(tag, "id")}`)) found.push(attr(tag, "src") || attr(tag, "data-src"));
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) if (/apple-touch-icon/i.test(attr(tag, "rel"))) found.push(attr(tag, "href"));
  return [...new Set(found.flatMap((href) => { try { return href && !href.startsWith("data:") ? [new URL(href, page).toString()] : []; } catch { return []; } }))].slice(0, 6);
}

/** Trims the empty edge, keeps transparency, and stores nothing bigger than the page needs. */
export async function toLogo(bytes: Buffer): Promise<{ data: Buffer; width: number; height: number } | null> {
  const { format, width = 0, height = 0 } = await sharp(bytes, { limitInputPixels: 60_000_000 }).metadata();
  if (!format || !["jpeg", "png", "webp", "avif", "heif", "gif", "svg"].includes(format)) return null;
  const vector = format === "svg";
  if (!vector && Math.max(width, height) < 96) return null;
  const image = sharp(bytes, { limitInputPixels: 60_000_000, ...(vector ? { density: Math.min(1200, Math.max(72, Math.round((72 * 800) / Math.max(width, height, 1)))) } : {}) }).rotate();
  const { data, info } = await image.trim({ threshold: 12 }).resize(800, 480, { fit: "inside", withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Whether what shows of it is all but white: made for a dark header, it would vanish on this page. */
export async function isPale(data: Buffer): Promise<boolean> {
  const raw = await sharp(data).ensureAlpha().resize(64, 64, { fit: "inside" }).raw().toBuffer();
  let light = 0, seen = 0;
  for (let i = 0; i < raw.length; i += 4) { light += raw[i + 3] * Math.min(raw[i], raw[i + 1], raw[i + 2]); seen += raw[i + 3]; }
  return seen === 0 || light / seen > 225;
}

export async function findLogo(site: string): Promise<{ data: Buffer; width: number; height: number } | null> {
  const start = safeUrl(site);
  if (!start || !hostOf(start)) return null;
  const page = await read(start.replace(/^http:/, "https:"));
  if (!page) return null;
  for (const href of logoLinks(page.bytes.toString("utf8"), page.url)) {
    try {
      const file = await read(href);
      const logo = file && (await toLogo(file.bytes));
      if (logo && !(await isPale(logo.data))) return logo;
    } catch { /* not an image after all: try the next */ }
  }
  return null;
}
