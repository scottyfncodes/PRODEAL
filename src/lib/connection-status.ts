import "server-only";
import type { Prisma } from "@prisma/client";
import { PROVIDERS } from "./connections";
import { db } from "./db";
import { CHECK_DAYS } from "./pricing";

/** What's on file from each known program, and which of it is old enough to look at again. */

const LIVE = { retailIds: { isEmpty: false }, status: { not: "ARCHIVED" } } satisfies Prisma.ProductWhereInput;

/** Priced items still in use whose price hasn't been looked at lately, or has ended. */
function dueWhere(now: Date): Prisma.ProductOfferWhereInput {
  const cutoff = new Date(now.getTime() - CHECK_DAYS * 864e5);
  return {
    source: { active: true }, product: { status: { not: "ARCHIVED" } }, excluded: false,
    AND: [
      { OR: [{ priceCents: { not: null } }, { bps: { not: null } }] },
      { OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: cutoff } }, { expiresAt: { lte: now } }] },
    ],
  };
}

export async function dueByProgram(now = new Date()): Promise<{ id: string; slug: string; name: string; items: number }[]> {
  const known = await db.discountSource.findMany({ where: { slug: { in: PROVIDERS.map((p) => p.slug) } }, select: { id: true, slug: true, name: true, _count: { select: { productOffers: { where: dueWhere(now) } } } } });
  return known.filter((s) => s._count.productOffers > 0).map((s) => ({ id: s.id, slug: s.slug, name: s.name, items: s._count.productOffers }));
}

export async function connections(now = new Date()) {
  const [rows, due, live] = await Promise.all([
    db.discountSource.findMany({
      where: { slug: { in: PROVIDERS.map((p) => p.slug) } },
      include: { _count: { select: { brandOffers: { where: { active: true } }, productOffers: { where: { excluded: false, product: { status: { not: "ARCHIVED" } } } } } } },
    }),
    dueByProgram(now),
    db.product.aggregate({ where: LIVE, _count: true, _max: { retailAt: true } }),
  ]);
  return PROVIDERS.map((provider) => {
    const source = rows.find((s) => s.slug === provider.slug) ?? null;
    return {
      provider, source, brands: source?._count.brandOffers ?? 0, items: provider.live ? live._count : source?._count.productOffers ?? 0,
      /** The last time anything from it was brought in or looked at. */
      checkedAt: provider.live ? live._max.retailAt : source?.refreshedAt ?? null,
      due: due.find((d) => d.slug === provider.slug)?.items ?? 0,
    };
  });
}

/** Where the live items stand, for their own page. */
export async function liveDetail() {
  const [inStock, soldOut, oldest] = await Promise.all([
    db.product.count({ where: { ...LIVE, availability: "AVAILABLE" } }),
    db.product.count({ where: { ...LIVE, availability: "UNAVAILABLE" } }),
    db.product.aggregate({ where: LIVE, _min: { retailAt: true } }),
  ]);
  return { inStock, soldOut, oldest: oldest._min.retailAt };
}

/** One program's items, the ones that need another look first. */
export async function connectionDetail(sourceId: string, now = new Date()) {
  const [offers, late] = await Promise.all([
    db.productOffer.findMany({
      where: { sourceId, excluded: false, product: { status: { not: "ARCHIVED" } } },
      include: { product: { include: { brand: { select: { name: true } }, images: { orderBy: { sort: "asc" }, take: 1 } } } },
      orderBy: [{ product: { brand: { name: "asc" } } }, { product: { name: "asc" } }],
    }),
    db.productOffer.findMany({ where: { AND: [dueWhere(now), { sourceId }] }, select: { id: true } }),
  ]);
  const due = new Set(late.map((o) => o.id));
  return offers.map((o) => ({ ...o, due: due.has(o.id) })).sort((a, b) => Number(b.due) - Number(a.due));
}
