import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Grid } from "@/components/ProductCard";
import { requireUser } from "@/lib/auth";
import { collectionView, savedIds } from "@/lib/catalog";

const load = cache(collectionView);

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  await requireUser();
  return { title: (await load((await params).slug))?.title ?? "Not found" };
}

export default async function Collection({ params }: PageProps<"/collections/[slug]">) {
  const me = await requireUser();
  const shelf = await load((await params).slug);
  if (!shelf) notFound();
  const saved = await savedIds(me.id);
  return (
    <>
      {shelf.imageUrl && <div className="banner"><Image src={shelf.imageUrl} alt={shelf.imageAlt} fill sizes="100vw" quality={80} priority /></div>}
      <div className="wrap page">
        <div className="page-head"><h1>{shelf.title}</h1>{shelf.subtitle && <p className="muted">{shelf.subtitle}</p>}</div>
        {shelf.cards.length ? <><h2 className="sr">Products</h2><Grid items={shelf.cards} saved={saved} /></> : <p>Nothing is on this shelf right now.</p>}
      </div>
    </>
  );
}
