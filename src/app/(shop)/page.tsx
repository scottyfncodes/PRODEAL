import Image from "next/image";
import Link from "next/link";
import { after } from "next/server";
import { ProductCard, Rail } from "@/components/ProductCard";
import { requireUser } from "@/lib/auth";
import { brandDirectory, cards, collections, collectionView, justIn, onSale, savedIds, type Card } from "@/lib/catalog";
import { db } from "@/lib/db";
import { moneyExact } from "@/lib/money";
import { carryOn } from "@/lib/retail-sync";

export const maxDuration = 300;

type Shelf = Awaited<ReturnType<typeof collections>>[number];

function Feature({ shelf, wide }: { shelf: Shelf; wide?: boolean }) {
  return (
    <Link href={`/collections/${shelf.slug}`} className={`feature ${wide ? "wide bleed" : ""}`}>
      {shelf.imageUrl && <figure><Image src={shelf.imageUrl} alt={shelf.imageAlt} fill sizes={wide ? "(min-width: 900px) 800px, 100vw" : "(min-width: 640px) 50vw, 100vw"} quality={80} /></figure>}
      <span className="feature-copy">
        <h2 className={wide ? "" : "h3"}>{shelf.title}</h2>
        {shelf.subtitle && <p>{shelf.subtitle}</p>}
      </span>
    </Link>
  );
}

const Head = ({ title, href, label = "See all" }: { title: string; href?: string; label?: string }) => (
  <div className="section-head"><h2>{title}</h2>{href && <Link className="link small" href={href}>{label}<span className="sr"> in {title}</span></Link>}</div>
);

export default async function Home() {
  const me = await requireUser();
  after(() => carryOn().catch((error: Error) => console.error("Retail lookup:", error.message)));
  const [saved, checked, newest, picks, shelves, activities, brands, due] = await Promise.all([
    savedIds(me.id),
    // Only prices someone has checked are ever called a saving here.
    cards({ OR: [{ overrideCents: { not: null } }, { offers: { some: { confidence: "CONFIRMED" } } }] }, 200),
    justIn(24),
    cards({ featured: true }, 3),
    collections(),
    db.category.findMany({ where: { kind: "ACTIVITY", products: { some: { product: onSale } } }, orderBy: { sort: "asc" } }),
    brandDirectory({ featured: true }).then((b) => b.slice(0, 12)),
    db.order.findFirst({ where: { userId: me.id, status: "AWAITING_PAYMENT", paymentSentAt: null }, orderBy: { createdAt: "asc" } }),
  ]);
  const [season, ...others] = shelves;
  const seasonal = season ? await collectionView(season.slug) : null;
  const buyable = (c: Card) => c.available;
  const featured = picks.filter(buyable);
  const early = new Set([...(seasonal?.cards.slice(0, 4) ?? []), ...featured].map((c) => c.id));
  const best = checked.filter((c) => buyable(c) && !early.has(c.id) && c.price.state === "CONFIRMED" && c.price.savingsCents > 0).sort((a, b) => b.price.savingsBps - a.price.savingsBps).slice(0, 4);
  // Nothing appears twice while there is enough to go around.
  const shown = new Set([...early, ...best.map((c) => c.id)]);
  const fresh = newest.filter((c) => buyable(c) && !shown.has(c.id)).slice(0, 10);

  return (
    <>
      {due && (
        <Link className="due" href={`/orders/${due.number}`}>
          <span className="wrap"><span>Order #{due.number} is confirmed at {moneyExact(due.confirmedTotal ?? 0)}</span><span className="link">Pay now</span></span>
        </Link>
      )}
      <section className="lead">
        <div className="wrap">
          <div className="lead-photo"><Image src="/photos/skier.webp" alt="A ski tourer walking up through falling snow" fill sizes="(min-width: 900px) 62vw, 100vw" quality={80} priority /></div>
          <div className="lead-copy">
            <h1><span>Premium gear.</span> <span>Insider prices.</span></h1>
            <p>Your own private outfitter, {me.name.split(" ")[0]}.</p>
            <Link className="btn" href="/shop">Shop everything</Link>
          </div>
        </div>
      </section>

      {season && seasonal && (
        <section className="section">
          <div className="wrap stack season">
            <Feature shelf={season} wide />
            <Rail label={season.title} items={seasonal.cards.slice(0, 10)} saved={saved} />
          </div>
        </section>
      )}

      {activities.length > 0 && (
        <section className="section">
          <div className="wrap">
            <h2 className="sr">Shop by activity</h2>
            <ul className="index" role="list">
              {activities.map((a, i) => <li key={a.id}><Link href={`/shop?category=${a.slug}`}>{a.name}</Link>{i < activities.length - 1 && ", "}</li>)}
            </ul>
          </div>
        </section>
      )}

      {featured.length > 0 && (
        <section className="section">
          <div className="wrap"><Head title="Worth a look" /><ul className="grid three picks" role="list">{featured.map((c) => <li key={c.id}><ProductCard card={c} saved={saved.has(c.id)} /></li>)}</ul></div>
        </section>
      )}

      {best.length > 0 && (
        <section className="section">
          <div className="wrap">
            <Head title="Best verified savings" href="/shop?confirmed=1&sort=savings" />
            <ul className="grid" role="list">{best.map((c) => <li key={c.id}><ProductCard card={c} saved={saved.has(c.id)} /></li>)}</ul>
          </div>
        </section>
      )}

      {others.length > 0 && (
        <section className="section"><div className="wrap"><div className={`stack ${others.length > 1 ? "pair" : ""}`}>{others.slice(0, 4).map((s) => <Feature key={s.id} shelf={s} wide={others.length === 1} />)}</div></div></section>
      )}

      {fresh.length > 0 && (
        <section className="section"><div className="wrap"><Head title="Just in" href="/shop" /><Rail label="Just in" items={fresh} saved={saved} /></div></section>
      )}

      {brands.length > 0 && (
        <section className="section">
          <div className="wrap">
            <Head title="Brands" href="/brands" />
            <ul className="brand-row" role="list">{brands.map((b) => <li key={b.slug}><Link href={`/brands/${b.slug}`}>{b.name}</Link></li>)}</ul>
          </div>
        </section>
      )}

      <section className="finder">
        <div className="wrap">
          <h2>Seen something you want?</h2>
          <p>Paste the link from any shop. You&rsquo;ll hear back with whether it can be had, and for how much.</p>
          <form action="/request">
            <label className="sr" htmlFor="find">Link to the product</label>
            <input id="find" name="url" type="url" inputMode="url" placeholder="Paste a link" autoComplete="off" />
            <button className="btn on-photo">Continue</button>
          </form>
        </div>
      </section>
    </>
  );
}
