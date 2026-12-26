import Image from "next/image";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { Directory } from "@/components/Directory";
import { requireUser } from "@/lib/auth";
import { favoriteIds, listedBrands } from "@/lib/brands";
import { CATEGORIES } from "@/lib/categories";
import { db } from "@/lib/db";
import { collectMissingLogos } from "@/lib/logos";
import { offText } from "@/lib/pricing";

export const maxDuration = 300;

export default async function Home() {
  const me = await requireUser();
  const [brands, favorites, unlisted] = await Promise.all([listedBrands(), favoriteIds(me.id).then((ids) => new Set(ids)), me.role === "ADMIN" ? db.brand.count({ where: { confirmedAt: null, hidden: false } }) : 0]);
  // The owner's visit fills in missing logos, as it does on their own Brands page. Nobody else's does.
  if (me.role === "ADMIN") after(() => collectMissingLogos(200_000).catch((error) => console.error("Logo search failed.", error)));
  return (
    <>
      <section className="lead">
        <div className="wrap">
          <div className="lead-photo"><Image src="/photos/skier.webp" alt="A ski tourer walking up through falling snow" fill sizes="(min-width: 900px) 62vw, 100vw" quality={80} priority /></div>
          <div className="lead-copy">
            <h1><span>Premium gear.</span> <span>Insider prices.</span></h1>
            <p>Find something you like on a brand&rsquo;s own site, {me.name.split(" ")[0]}, then ask. You&rsquo;ll hear back with the real price.</p>
          </div>
        </div>
      </section>

      <section className="wrap directory" id="brands" aria-labelledby="brands-title">
        <h2 className="sr" id="brands-title">Brands</h2>
        {brands.length > 0 ? (
          <Suspense>
            <Directory
              brands={brands.map((b) => ({ id: b.id, slug: b.slug, name: b.name, logoUrl: b.logoUrl, deal: b.minBps === null ? "On request" : offText(b), categories: CATEGORIES.map((c) => c.slug).filter((s) => b.categories.includes(s)), favorite: favorites.has(b.id) }))}
              categories={CATEGORIES.filter((c) => brands.some((b) => b.categories.includes(c.slug))).map(({ slug, name }) => ({ slug, name }))}
            />
          </Suspense>
        ) : me.role === "ADMIN" ? (
          <div className="empty"><h2>No brands are live yet</h2><p>A brand shows up here once you&rsquo;ve confirmed it. {unlisted} are ready for you.</p><Link className="btn" href="/admin/brands">Confirm your brands</Link></div>
        ) : (
          <div className="empty"><h2>The first brands are on their way</h2><p>If you already know what you&rsquo;d like, ask for it now.</p><Link className="btn" href="/request">Request gear</Link></div>
        )}
      </section>

      <section className="finder">
        <div className="wrap">
          <h2>Found something already?</h2>
          <p>Paste its link and you&rsquo;ll hear back with the real price, and whether it&rsquo;s in stock.</p>
          <form action="/request">
            <label className="sr" htmlFor="find">Link to the product</label>
            <input id="find" name="url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Paste a link" autoComplete="off" />
            <button className="btn on-photo">Continue</button>
          </form>
        </div>
      </section>
    </>
  );
}
