import type { Metadata } from "next";
import Link from "next/link";
import { ListPicker, MoveToCart } from "@/components/BagButtons";
import { ProductCard } from "@/components/ProductCard";
import { requireUser } from "@/lib/auth";
import { wishlistOf } from "@/lib/catalog";
import { money } from "@/lib/money";

export const metadata: Metadata = { title: "Saved" };

export default async function Saved() {
  const me = await requireUser();
  const items = await wishlistOf(me.id);
  const lists = [...new Set(items.map((i) => i.list).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const groups = ["", ...lists].map((name) => ({ name, items: items.filter((i) => i.list === name) })).filter((g) => g.items.length);
  return (
    <div className="wrap page">
      <h1>Saved</h1>
      {items.length === 0 ? (
        <div className="empty"><h2>Nothing saved yet</h2><p>Tap the heart on anything you like. If its confirmed price changes, you&rsquo;ll see it here.</p><Link className="btn" href="/shop">Browse the shop</Link></div>
      ) : groups.map((g) => (
        <section className="saved-group" key={g.name}>
          <h2 className={lists.length > 0 ? undefined : "sr"}>{g.name || (lists.length > 0 ? "Everything else" : "Products")}</h2>
          <ul className="grid" role="list">
            {g.items.map((i) => (
              <li key={i.id}>
                <ProductCard card={i.card} saved />
                {i.changedCents !== 0 && <p className="changed small">{i.changedCents < 0 ? `Down ${money(-i.changedCents)} since you saved it` : `Up ${money(i.changedCents)} since you saved it`}</p>}
                <div className="saved-actions">
                  {!i.card.available ? null : i.needsOptions ? <Link className="btn quiet small" href={`/p/${i.card.slug}`}>Choose options</Link> : <MoveToCart productId={i.card.id} />}
                  <ListPicker id={i.id} name={i.card.name} list={i.list} lists={lists} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
