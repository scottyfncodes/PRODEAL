import "server-only";
import type { Prisma, RecipientPolicy } from "@prisma/client";
import { db } from "./db";

/**
 * The one rule for what a requester sees: a brand the owner confirmed by hand
 * that isn't hidden, through a membership whose rules the owner has read and that
 * lets them buy for someone else. Without a confirmed discount it's "price on request".
 * Every requester-facing query goes through this.
 */
export const listed = {
  confirmedAt: { not: null },
  hidden: false,
  OR: [{ programId: null }, { program: { policy: { in: ["ALLOWED", "GIFTABLE_ONLY"] } } }],
} satisfies Prisma.BrandWhereInput;

/** Only what a requester may see. The program, its policy's wording and private notes stay behind. */
const shown = {
  id: true, slug: true, name: true, blurb: true, websiteUrl: true, logoUrl: true, categories: true, minBps: true, maxBps: true, confirmedAt: true, exclusions: true, restrictions: true,
} satisfies Prisma.BrandSelect;

export type ListedBrand = Prisma.BrandGetPayload<{ select: typeof shown }>;

const byName = (a: { name: string }, b: { name: string }) => a.name.replace(/^the\s+/i, "").localeCompare(b.name.replace(/^the\s+/i, ""), "en", { sensitivity: "base" });

export const listedBrands = async (): Promise<ListedBrand[]> => (await db.brand.findMany({ where: listed, select: shown })).sort(byName);

export const listedBrand = async (slug: string) => {
  const brand = await db.brand.findFirst({ where: { AND: [listed, { slug }] }, select: { ...shown, program: { select: { policy: true } } } });
  if (!brand) return null;
  const { program, ...rest } = brand;
  return { ...rest, someItemsOnly: program?.policy === "GIFTABLE_ONLY" };
};

export const favoriteIds = async (userId: string): Promise<string[]> => (await db.favorite.findMany({ where: { userId }, select: { brandId: true } })).map((f) => f.brandId);

export const POLICY_LABEL: Record<RecipientPolicy, string> = {
  UNREVIEWED: "I haven’t checked yet",
  ALLOWED: "I can buy for family",
  GIFTABLE_ONLY: "Only giftable items, or friends and family events",
  MEMBER_ONLY: "Only for my own use",
};

export const POLICY_SHORT: Record<RecipientPolicy, string> = { UNREVIEWED: "Needs your answer", ALLOWED: "Family allowed", GIFTABLE_ONLY: "Some items only", MEMBER_ONLY: "Own use only" };

/** What the owner vouches for when quoting, in the terms of the program it's bought through. */
export const eligibleText = (policy: RecipientPolicy | null, program: string, who: string): string =>
  policy === null ? `I can buy this for ${who}`
  : policy === "GIFTABLE_ONLY" ? `${program} lets me buy this item for ${who}: it’s marked giftable, or a friends and family event is on`
  : `${program}’s rules let me buy this for ${who}`;
