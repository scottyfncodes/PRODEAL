import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Gallery } from "@/components/Gallery";
import { Plate } from "@/components/Photo";
import { Rail } from "@/components/ProductCard";
import { ProductOptions } from "@/components/ProductOptions";
import { requireUser } from "@/lib/auth";
import { compareSizes, productView, related, savedIds, type ProductView } from "@/lib/catalog";
import { money, percent } from "@/lib/money";
import { freshenQuietly, HOUR } from "@/lib/retail-sync";
import { ago, day } from "@/lib/text";

/** An item kept current from its store is looked at again on the way in, if it's been a while. */
const load = cache(async (slug: string) => { await freshenQuietly({ slug }); return productView(slug); });

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  await requireUser();
  const p = await load((await params).slug);
  return { title: p ? `${p.brand.name} ${p.name}` : "Not found" };
}

function PriceBlock({ p }: { p: ProductView }) {
  const { price } = p;
  if (price.cents === null) {
    return (
      <div className="pdp-price">
        <p className="now">{money(price.msrpCents)}</p>
        <p className="was">Retail price</p>
        <p className="basis">This is the retail price, as there&rsquo;s no discount on file yet. Your own price is confirmed before you pay.</p>
      </div>
    );
  }
  return (
    <div className="pdp-price">
      <p className="now">{money(price.cents)}{price.state === "ESTIMATED" && <span className="est"> estimated</span>}</p>
      {price.savingsCents > 0 && <p className="was"><s className="muted">{money(price.msrpCents)}</s> &nbsp;You save {money(price.savingsCents)} ({percent(Math.round(price.savingsBps / 100) * 100)})</p>}
      <p className="basis">
        {price.state === "CONFIRMED"
          ? <><strong>Verified price</strong>{p.verifiedAt && `, last checked ${day(p.verifiedAt)}`}.</>
          : p.live ? <><strong>Estimated purchase price</strong>, {percent(Math.round(price.savingsBps / 100) * 100)} off {p.live.own ? <>{p.brand.name}&rsquo;s</> : "the"} regular price. The exact price is confirmed before you pay.</>
          : <><strong>Estimated price</strong>, from the discount on file. The exact price is confirmed before you pay.</>}
      </p>
      {p.live?.saleCents && <p className="basis">On sale at {p.live.store} today, from {money(p.live.saleCents)}.</p>}
    </div>
  );
}

const STOCK = {
  AVAILABLE: "In stock when last checked.",
  UNKNOWN: "Stock is checked when you send your order.",
  UNAVAILABLE: "Not available right now. Save it and check back.",
};

/** What a public store shows, and when that was. Only a look in the last couple of hours counts as live. */
function LiveStock({ p, live: { at, store, own } }: { p: ProductView; live: NonNullable<ProductView["live"]> }) {
  const old = Date.now() - at.getTime(), again = (!own || old > 48 * HOUR) && " It’s checked again when you send your order.", stock = p.availability === "UNAVAILABLE" ? "sold out" : "in stock";
  if (old < 2 * HOUR) return <><strong>Live</strong> from {store}: {stock}, checked {ago(at)}.{again}</>;
  return <>{stock === "in stock" ? "In stock" : "Sold out"} at {store} when last checked, {ago(at)}.{again}</>;
}

export default async function Product({ params }: PageProps<"/p/[slug]">) {
  const me = await requireUser();
  const p = await load((await params).slug);
  if (!p) notFound();
  const [saved, more] = await Promise.all([savedIds(me.id), related(p)]);
  const sizes = [...new Set(p.variants.map((v) => v.size).filter(Boolean))].sort(compareSizes);
  const colors = [...new Set(p.variants.map((v) => v.color).filter(Boolean))];

  return (
    <div className="wrap page pdp-page has-buybar">
      <div className="pdp">
        <Gallery count={p.images.length}>
          {(p.images.length ? p.images : [null]).map((image, i) => <li key={i} data-color={colors.find((c) => image?.alt.endsWith(` in ${c}`))}><Plate image={image} sizes="(min-width: 900px) 680px, 100vw" eager={i === 0} /></li>)}
        </Gallery>
        <div className="pdp-copy">
          <div className="pdp-title">
            <Link href={`/brands/${p.brand.slug}`}>{p.brand.name}</Link>
            <h1>{p.name}</h1>
          </div>
          <PriceBlock p={p} />
          <ProductOptions productId={p.id} name={p.name} sizes={sizes} colors={colors} variants={p.variants} available={p.available} saved={saved.has(p.id)} />
          {p.live && !colors.length && <p className="muted small">This is for the {/\b(?:skis?|snowboards?|bindings?|helmets?|harness|bikes?|poles?|paddles?)\b/i.test(p.name) && !p.variants.some((v) => v.size) ? "one pictured. If it comes in sizes or colors, say which" : "color pictured. For another, say so"} when you send your order.</p>}
          <p className="muted small">{p.live ? <LiveStock p={p} live={p.live} /> : STOCK[p.availability]}{p.isSample && " This is a sample item, here to show how the shop works."}</p>
          {me.role === "ADMIN" && <p className="muted small">Only you see this: <Link className="link" href={`/admin/products/${p.id}`}>compare programs</Link> or <Link className="link" href={`/admin/brands/${p.brandId}`}>change {p.brand.name}&rsquo;s discount</Link>.</p>}
          {p.description && <p className="prose">{p.description}</p>}
          {p.specs.length > 0 && <dl className="specs">{p.specs.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>}
        </div>
      </div>
      {more.length > 0 && <section className="section"><div className="section-head"><h2>Goes well with</h2></div><Rail label="Goes well with" items={more} saved={saved} /></section>}
    </div>
  );
}
