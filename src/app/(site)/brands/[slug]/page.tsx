import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Logo";
import { requireUser } from "@/lib/auth";
import { favoriteIds, listedBrand } from "@/lib/brands";
import { categoryNames } from "@/lib/categories";
import { offText } from "@/lib/pricing";
import { day, hostOf } from "@/lib/text";

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  await requireUser();
  return { title: (await listedBrand((await params).slug))?.name ?? "Brand" };
}

export default async function BrandPage({ params }: PageProps<"/brands/[slug]">) {
  const me = await requireUser();
  const brand = await listedBrand((await params).slug);
  if (!brand) notFound();
  const favorite = (await favoriteIds(me.id)).includes(brand.id), kinds = categoryNames(brand.categories);
  return (
    <div className="wrap page brand-page">
      <div className="mast"><Logo name={brand.name} url={brand.logoUrl} eager /><FavoriteButton id={brand.id} name={brand.name} on={favorite} /></div>
      <div className="brand-copy">
        <div className="page-head">
          <h1 className={brand.logoUrl ? undefined : "sr"}>{brand.name}</h1>
          {kinds.length > 0 && <p className="muted">{kinds.join(", ")}</p>}
          {brand.blurb && <p>{brand.blurb}</p>}
        </div>
        <div className="deal">
          <p className="now">{offText(brand)}</p>
          <p className="muted small">{brand.minBps === null ? "Pick something you like and you’ll hear back with the exact price." : `The usual discount, checked ${day(brand.confirmedAt!)}. You’ll get the exact price for what you choose.`}</p>
        </div>
        <div className="actions">
          {brand.websiteUrl && <a className="btn" href={brand.websiteUrl} target="_blank" rel="noopener noreferrer">Browse {hostOf(brand.websiteUrl)}<Icon name="out" size={17} /></a>}
          <Link className={brand.websiteUrl ? "btn quiet" : "btn"} href={`/request?brand=${brand.slug}`}>Request gear</Link>
        </div>
        {(brand.exclusions || brand.restrictions || brand.someItemsOnly) && (
          <dl className="terms">
            {brand.exclusions && <div><dt>Not included</dt><dd>{brand.exclusions}</dd></div>}
            {(brand.restrictions || brand.someItemsOnly) && <div><dt>Good to know</dt><dd>{[brand.someItemsOnly && "Not everything can be bought for someone else. Yours gets checked before you hear a price.", brand.restrictions].filter(Boolean).join("\n")}</dd></div>}
          </dl>
        )}
      </div>
    </div>
  );
}
