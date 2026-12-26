import "server-only";
import type { Prisma } from "@prisma/client";
import { searchTextFor } from "./catalog";
import { isPersonal } from "./connections";
import { db } from "./db";
import type { BrandRow, ProductRow } from "./import-parse";
import { brandKey, slugify } from "./text";

export interface Tally { created: number; updated: number }

type Tx = Prisma.TransactionClient;

/** Slugs for new rows, unique against the database and each other. */
function slugger(taken: Set<string>) {
  return (base: string) => {
    const root = base || "item";
    let slug = root;
    for (let n = 2; taken.has(slug); n++) slug = `${root}-${n}`;
    taken.add(slug);
    return slug;
  };
}

/** Finds each brand by its match key, creating the ones that are new. */
async function ensureBrands(tx: Tx, rows: { name: string; websiteUrl?: string | null }[]): Promise<{ ids: Map<string, string>; created: number }> {
  const existing = await tx.brand.findMany({ select: { id: true, matchKey: true, slug: true } });
  const ids = new Map(existing.map((b) => [b.matchKey, b.id]));
  const slug = slugger(new Set(existing.map((b) => b.slug)));
  const fresh = new Map<string, Prisma.BrandCreateManyInput>();
  for (const r of rows) {
    const matchKey = brandKey(r.name);
    if (!ids.has(matchKey) && !fresh.has(matchKey)) fresh.set(matchKey, { matchKey, name: r.name, slug: slug(slugify(r.name)), websiteUrl: r.websiteUrl });
  }
  if (fresh.size) {
    for (const b of await tx.brand.createManyAndReturn({ data: [...fresh.values()], select: { id: true, matchKey: true } })) ids.set(b.matchKey, b.id);
  }
  return { ids, created: fresh.size };
}

/** Adds brands to one source's directory. A brand already known keeps its name and its other offers. */
export async function applyBrands(rows: BrandRow[], sourceId: string): Promise<Tally> {
  return db.$transaction(async (tx) => {
    const { ids, created } = await ensureBrands(tx, rows);
    const had = new Set((await tx.brandOffer.findMany({ where: { sourceId }, select: { brandId: true } })).map((o) => o.brandId));
    const now = new Date();
    const terms = (r: BrandRow) => ({
      minBps: r.minBps, maxBps: r.maxBps, exclusions: r.exclusions || null, active: true,
      confidence: r.confirmed ? ("CONFIRMED" as const) : ("REPORTED" as const), lastVerifiedAt: r.confirmed ? now : null,
    });
    const event = (r: BrandRow) => (r.giftUntil ? { giftBps: r.giftBps, giftUntil: r.giftUntil } : {});
    await tx.brandOffer.createMany({ data: rows.filter((r) => !had.has(ids.get(brandKey(r.name))!)).map((r) => ({ brandId: ids.get(brandKey(r.name))!, sourceId, ...terms(r), ...event(r) })) });
    let updated = 0;
    for (const r of rows) {
      const brandId = ids.get(brandKey(r.name))!;
      if (!had.has(brandId)) continue;
      updated += 1;
      // A bare name says only that the brand is still listed. It never erases a known rate.
      const bare = r.minBps === null && !r.exclusions;
      await tx.brandOffer.update({ where: { brandId_sourceId: { brandId, sourceId } }, data: { ...(bare ? { active: true } : terms(r)), ...event(r) } });
    }
    return { created, updated };
  }, { timeout: 120_000, maxWait: 10_000 });
}

/**
 * Adds or updates products. The price belongs to `sourceId`; other sources' prices are untouched.
 * From a program that is the owner's own, only what is marked giftable goes into the shop.
 */
export async function applyProducts(rows: ProductRow[], sourceId: string | null, publish: boolean): Promise<Tally> {
  const tally: Tally = { created: 0, updated: 0 };
  const source = sourceId ? await db.discountSource.findUniqueOrThrow({ where: { id: sourceId } }) : null;
  const personal = source !== null && isPersonal(source.recipientPolicy);
  // In batches: one bad connection never undoes a long import that was nearly done.
  for (let at = 0; at < rows.length; at += 100) {
    const batch = rows.slice(at, at + 100);
    await db.$transaction(async (tx) => {
      const { ids } = await ensureBrands(tx, batch.map((r) => ({ name: r.brand })));
      // Ties the brand to the program, so one that is only here for the owner's own prices isn't listed to shoppers.
      if (personal) await tx.brandOffer.createMany({ data: [...new Set(batch.map((r) => ids.get(brandKey(r.brand))!))].map((brandId) => ({ brandId, sourceId: source.id })), skipDuplicates: true });
      const categories = await tx.category.findMany();
      const byName = new Map(categories.flatMap((c) => [[c.slug, c], [slugify(c.name), c]] as const));
      const known = await tx.product.findMany({
        where: { OR: [{ externalId: { in: batch.flatMap((r) => r.externalId ?? []) } }, { brandId: { in: batch.map((r) => ids.get(brandKey(r.brand))!) }, name: { in: batch.map((r) => r.name) } }] },
        select: { id: true, externalId: true, brandId: true, name: true },
      });
      const wanted = batch.map((r) => slugify(`${r.brand} ${r.name}`));
      const slug = slugger(new Set((await tx.product.findMany({ where: { OR: wanted.map((w) => ({ slug: { startsWith: w } })) }, select: { slug: true } })).map((p) => p.slug)));
      const now = new Date();

      for (const r of batch) {
        const brandId = ids.get(brandKey(r.brand))!;
        const match = known.find((p) => (r.externalId && p.externalId === r.externalId) || (p.brandId === brandId && p.name === r.name));
        const cats = r.categories.map((c) => byName.get(slugify(c))).filter((c) => c !== undefined);
        const variants = (r.sizes.length ? r.sizes : [""]).flatMap((size) => (r.colors.length ? r.colors : [""]).map((color) => ({ size, color }))).filter((v) => v.size || v.color).map((v, sort) => ({ ...v, sort }));
        const base = {
          name: r.name, msrpCents: r.msrpCents, ...(r.externalId ? { externalId: r.externalId } : {}),
          ...(r.url ? { sourceUrl: r.url } : {}), ...(r.description ? { description: r.description } : {}), ...(r.confirmed ? { lastVerifiedAt: now } : {}),
        };
        const live = publish && (!personal || r.giftable === true);
        let id: string;
        if (match) {
          id = match.id;
          await tx.product.update({ where: { id }, data: base });
          tally.updated += 1;
        } else {
          id = (await tx.product.create({
            data: { ...base, brandId, slug: slug(slugify(`${r.brand} ${r.name}`)), status: live ? "ACTIVE" : "DRAFT", publishedAt: live ? now : null },
            select: { id: true },
          })).id;
          tally.created += 1;
        }
        // Only what the file provides is replaced, so photos added by hand survive a price update.
        if (r.images.length) {
          await tx.productImage.deleteMany({ where: { productId: id } });
          await tx.productImage.createMany({ data: r.images.map((url, sort) => ({ productId: id, url, alt: `${r.brand} ${r.name}`, sort })) });
        }
        if (variants.length) {
          await tx.variant.deleteMany({ where: { productId: id } });
          await tx.variant.createMany({ data: variants.map((v) => ({ productId: id, ...v })) });
        }
        if (cats.length) {
          await tx.productCategory.deleteMany({ where: { productId: id } });
          await tx.productCategory.createMany({ data: cats.map((c) => ({ productId: id, categoryId: c.id })), skipDuplicates: true });
        }
        // Built from what the product has now, since a price list may leave out its categories and colors.
        const whole = await tx.product.findUniqueOrThrow({ where: { id }, select: { brand: { select: { name: true } }, categories: { select: { category: { select: { name: true } } } }, variants: { select: { color: true } } } });
        await tx.product.update({ where: { id }, data: { searchText: searchTextFor({ name: r.name, brandName: whole.brand.name, categories: whole.categories.map((c) => c.category.name), colors: [...new Set(whole.variants.map((v) => v.color).filter(Boolean))] }) } });
        if (sourceId && (r.priceCents !== null || r.bps !== null)) {
          const terms = { priceCents: r.priceCents, bps: r.priceCents === null ? r.bps : null, excluded: false, confidence: r.confirmed ? ("CONFIRMED" as const) : ("REPORTED" as const), lastVerifiedAt: r.confirmed ? now : null,
            ...(r.offerUrl ? { url: r.offerUrl } : {}), ...(r.giftable === null ? {} : { giftSeenAt: r.giftable ? now : null }), ...(r.until ? { expiresAt: r.until } : {}) };
          // A new price isn't held to an old one's end date.
          if (!r.until) await tx.productOffer.updateMany({ where: { productId: id, sourceId, expiresAt: { lte: now } }, data: { expiresAt: null } });
          await tx.productOffer.upsert({ where: { productId_sourceId: { productId: id, sourceId } }, create: { productId: id, sourceId, ...terms }, update: terms });
        }
      }
    }, { timeout: 120_000, maxWait: 10_000 });
  }
  return tally;
}
