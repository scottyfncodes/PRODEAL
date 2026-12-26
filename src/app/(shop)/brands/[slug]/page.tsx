import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Grid } from "@/components/ProductCard";
import { requireUser } from "@/lib/auth";
import { brandView, cards, savedIds } from "@/lib/catalog";
import { percent } from "@/lib/money";
import { hostOf } from "@/lib/text";

const load = cache(brandView);

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  await requireUser();
  return { title: (await load((await params).slug))?.name ?? "Not found" };
}

export default async function Brand({ params }: PageProps<"/brands/[slug]">) {
  const me = await requireUser();
  const brand = await load((await params).slug);
  if (!brand) notFound();
  const [items, saved] = await Promise.all([cards({ brandId: brand.id }), savedIds(me.id)]);
  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{brand.name}</h1>
        {brand.blurb && <p className="prose">{brand.blurb}</p>}
        {me.role === "ADMIN" && <p className="muted small"><Link className="link" href={`/admin/brands/${brand.id}`}>Change its programs or discount</Link></p>}
        {brand.bps !== null && <p className="muted">Estimated at around {percent(brand.bps)} off retail. Exact prices are confirmed item by item.</p>}
      </div>
      {items.length > 0 ? <><h2 className="sr">Products</h2><Grid items={items} saved={saved} /></> : (
        <div className="empty">
          <h2>Pick anything they make</h2>
          <p>{brand.name} is on file, though nothing is on the shelf yet. Find what you like{brand.websiteUrl ? <> on <a className="link" href={brand.websiteUrl} target="_blank" rel="noopener noreferrer">{hostOf(brand.websiteUrl)}</a></> : " on their site"}, then send the link.</p>
          <Link className="btn" href="/request">Send a link</Link>
        </div>
      )}
      {items.length > 0 && <p className="after-grid muted">Looking for something else they make? <Link className="link" href="/request">Send a link</Link>.</p>}
    </div>
  );
}
