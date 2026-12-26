import "server-only";
import type { Prisma } from "@prisma/client";
import { onSale } from "./catalog";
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

const shelved = { AND: [LIVE, onSale] } satisfies Prisma.ProductWhereInput;

/** One program's brands with what each brought in, and how they stand at other programs. */
export async function programBrands(sourceId: string) {
  const rows = await db.brand.findMany({
    where: { isSample: false, offers: { some: { sourceId } } }, orderBy: { name: "asc" },
    select: { id: true, name: true, catalogAt: true, catalogSkipped: true, offers: { where: { sourceId }, select: { minBps: true, active: true } }, _count: { select: { products: { where: { ...LIVE, status: "ACTIVE" } } } } },
  });
  return rows.map(({ offers: [offer], _count, ...b }) => ({ ...b, bps: offer.minBps, on: offer.active, items: _count.products }));
}

export async function connections(now = new Date()) {
  const [rows, due] = await Promise.all([db.discountSource.findMany({ where: { slug: { in: PROVIDERS.map((p) => p.slug) } } }), dueByProgram(now)]);
  return Promise.all(PROVIDERS.map(async (provider) => {
    const source = rows.find((s) => s.slug === provider.slug) ?? null;
    const theirs = { brand: { offers: { some: { sourceId: source?.id ?? "", active: true } } } };
    const [brands, items, looked, waiting] = source ? await Promise.all([
      db.brandOffer.count({ where: { sourceId: source.id, active: true } }),
      db.product.count({ where: { AND: [shelved, theirs] } }),
      db.brand.aggregate({ where: theirs.brand, _max: { catalogAt: true } }),
      db.brand.count({ where: { ...theirs.brand, hidden: false, isSample: false, catalogAt: null } }),
    ]) : [0, 0, null, 0];
    return { provider, source, brands, items, waiting, checkedAt: looked?._max.catalogAt ?? null, due: due.find((d) => d.slug === provider.slug)?.items ?? 0 };
  }));
}

/** Where the live items stand, for their own page. */
export async function liveDetail(sourceId: string) {
  const theirs = { brand: { offers: { some: { sourceId, active: true } } } };
  const count = (availability: "AVAILABLE" | "UNAVAILABLE") => db.product.count({ where: { AND: [shelved, theirs, { availability }] } });
  const [inStock, soldOut] = await Promise.all([count("AVAILABLE"), count("UNAVAILABLE")]);
  return { inStock, soldOut };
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
