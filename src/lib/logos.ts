import "server-only";
import { db } from "./db";
import { findLogo, type Logo, type Missing } from "./logo";

/** The owner chose the name in type over a logo, so none is looked for again. */
export const BY_NAME = "";
const MONTH = 30 * 864e5, AT_ONCE = 12;

export interface LogoResult { id: string; url?: string; missing?: Missing }

export const keepLogo = async (logo: Logo): Promise<string> =>
  `/media/${(await db.media.create({ data: { mime: "image/webp", bytes: new Uint8Array(logo.data), width: logo.width, height: logo.height }, select: { id: true } })).id}`;

export const dropLogo = async (url: string | null | undefined): Promise<void> => {
  if (url) await db.media.deleteMany({ where: { id: url.replace("/media/", "") } });
};

async function collect({ id, name, websiteUrl }: { id: string; name: string; websiteUrl: string | null }): Promise<LogoResult> {
  // One slow site never holds up the rest.
  const logo = await Promise.race([findLogo(websiteUrl!, name).catch(() => "none" as const), new Promise<Missing>((done) => setTimeout(done, 40_000, "away"))]);
  if (typeof logo === "string") return { id, missing: logo };
  const url = await keepLogo(logo);
  // Someone may have added one by hand meanwhile. Theirs stays.
  const { count } = await db.brand.updateMany({ where: { id, logoUrl: null }, data: { logoUrl: url } });
  if (!count) await dropLogo(url);
  return { id, url: count ? url : undefined };
}

/** Looks for the logos of these brands now, however lately they were tried. */
export async function collectLogos(ids: string[]): Promise<LogoResult[]> {
  const brands = await db.brand.findMany({ where: { id: { in: ids }, logoUrl: null, websiteUrl: { not: null } }, select: { id: true, name: true, websiteUrl: true } });
  await db.brand.updateMany({ where: { id: { in: brands.map((b) => b.id) } }, data: { logoTriedAt: new Date() } });
  return Promise.all(brands.map(collect));
}

/**
 * Fills in missing logos on its own, a dozen at a time, until they're done or time is up. Each brand is claimed first,
 * so two runs never repeat the work. The log says which weren't found, and why.
 */
export async function collectMissingLogos(forMs: number): Promise<{ tried: number; found: number }> {
  const until = Date.now() + forMs, total = { tried: 0, found: 0 }, missed: Record<Missing, string[]> = { away: [], other: [], none: [] };
  const due = () => ({ logoUrl: null, websiteUrl: { not: null }, OR: [{ logoTriedAt: null }, { logoTriedAt: { lt: new Date(Date.now() - MONTH) } }] });
  const worker = async () => {
    while (Date.now() < until) {
      const next = await db.brand.findFirst({ where: due(), orderBy: [{ confirmedAt: { sort: "asc", nulls: "last" } }, { name: "asc" }], select: { id: true, name: true, websiteUrl: true } });
      if (!next) return;
      const { count } = await db.brand.updateMany({ where: { AND: [{ id: next.id }, due()] }, data: { logoTriedAt: new Date() } });
      if (!count) continue;
      total.tried++;
      const { url, missing } = await collect(next);
      if (url) total.found++;
      if (missing) missed[missing].push(next.name);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (total.tried) console.info(`Logos: ${total.found} of ${total.tried} found.`, JSON.stringify(missed));
  return total;
}
