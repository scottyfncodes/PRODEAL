import "server-only";
import type { Prisma } from "@prisma/client";
import { PROVIDERS } from "./connections";
import { db } from "./db";
import { GIFT_DAYS, isStale } from "./pricing";

/** What's on file from each known program, and which of it is old enough to look at again. */

/** Priced items still in use whose price or giftable mark hasn't been looked at lately, or has ended. */
function dueWhere(now: Date): Prisma.ProductOfferWhereInput {
  const cutoff = new Date(now.getTime() - GIFT_DAYS * 864e5);
  return {
    source: { active: true }, product: { status: { not: "ARCHIVED" } }, excluded: false,
    AND: [
      { OR: [{ priceCents: { not: null } }, { bps: { not: null } }] },
      { OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: cutoff } }, { giftSeenAt: { lt: cutoff } }, { expiresAt: { lte: now } }] },
    ],
  };
}

export async function dueByProgram(now = new Date()): Promise<{ id: string; slug: string; name: string; items: number }[]> {
  const known = await db.discountSource.findMany({ where: { slug: { in: PROVIDERS.map((p) => p.slug) } }, select: { id: true, slug: true, name: true, _count: { select: { productOffers: { where: dueWhere(now) } } } } });
  return known.filter((s) => s._count.productOffers > 0).map((s) => ({ id: s.id, slug: s.slug, name: s.name, items: s._count.productOffers }));
}

export async function connections(now = new Date()) {
  const [rows, due] = await Promise.all([
    db.discountSource.findMany({
      where: { slug: { in: PROVIDERS.map((p) => p.slug) } },
      include: { _count: { select: { brandOffers: { where: { active: true } }, productOffers: { where: { excluded: false } } } } },
    }),
    dueByProgram(now),
  ]);
  return PROVIDERS.map((provider) => {
    const source = rows.find((s) => s.slug === provider.slug) ?? null;
    return { provider, source, brands: source?._count.brandOffers ?? 0, items: source?._count.productOffers ?? 0, due: due.find((d) => d.slug === provider.slug)?.items ?? 0 };
  });
}

/** One program's items, the ones that need another look first, and its events still to come or running. */
export async function connectionDetail(sourceId: string, now = new Date()) {
  const [offers, events] = await Promise.all([
    db.productOffer.findMany({
      where: { sourceId, excluded: false, product: { status: { not: "ARCHIVED" } } },
      include: { product: { include: { brand: { select: { name: true } }, images: { orderBy: { sort: "asc" }, take: 1 } } } },
      orderBy: [{ product: { brand: { name: "asc" } } }, { product: { name: "asc" } }],
    }),
    db.brandOffer.findMany({ where: { sourceId, giftUntil: { gt: now } }, include: { brand: { select: { name: true } } }, orderBy: { giftUntil: "asc" } }),
  ]);
  const due = new Set((await db.productOffer.findMany({ where: { AND: [dueWhere(now), { sourceId }] }, select: { id: true } })).map((o) => o.id));
  const items = offers.map((o) => ({ ...o, due: due.has(o.id), giftable: o.giftSeenAt !== null && !isStale(o.giftSeenAt, now) && !(o.expiresAt && o.expiresAt <= now) }));
  return { items: items.sort((a, b) => Number(b.due) - Number(a.due)), events };
}
