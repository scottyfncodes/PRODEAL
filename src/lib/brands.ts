import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/**
 * The one rule for what a requester sees: a brand the owner confirmed by hand
 * that isn't hidden. Without a confirmed discount it's "price on request".
 * Who an order may be for is the owner's own call on each request, never the app's.
 * Every requester-facing query goes through this.
 */
export const listed = {
  confirmedAt: { not: null },
  hidden: false,
} satisfies Prisma.BrandWhereInput;

/** Only what a requester may see. The program and private notes stay behind. */
const shown = {
  id: true, slug: true, name: true, blurb: true, websiteUrl: true, logoUrl: true, categories: true, keywords: true, minBps: true, maxBps: true, confirmedAt: true, exclusions: true, restrictions: true,
} satisfies Prisma.BrandSelect;

export type ListedBrand = Prisma.BrandGetPayload<{ select: typeof shown }>;

const byName = (a: { name: string }, b: { name: string }) => a.name.replace(/^the\s+/i, "").localeCompare(b.name.replace(/^the\s+/i, ""), "en", { sensitivity: "base" });

export const listedBrands = async (): Promise<ListedBrand[]> => (await db.brand.findMany({ where: listed, select: shown })).sort(byName);

export const listedBrand = (slug: string): Promise<ListedBrand | null> => db.brand.findFirst({ where: { AND: [listed, { slug }] }, select: shown });

/** The pro deal site a brand is bought through. For the owner's eyes only: check the role before calling. */
export const proDealSite = async (brandId: string) => (await db.brand.findUnique({ where: { id: brandId }, select: { program: { select: { name: true, websiteUrl: true } } } }))?.program ?? null;

export const favoriteIds = async (userId: string): Promise<string[]> => (await db.favorite.findMany({ where: { userId }, select: { brandId: true } })).map((f) => f.brandId);
