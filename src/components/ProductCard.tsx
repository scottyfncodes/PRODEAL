import Link from "next/link";
import type { Card, Price as PriceData } from "@/lib/catalog";
import { money } from "@/lib/money";
import { Plate } from "./Photo";
import { SaveButton } from "./SaveButton";

export function Price({ price, available = true }: { price: PriceData; available?: boolean }) {
  if (!available) return <p className="price"><span className="gone">Not available</span></p>;
  if (price.cents === null) return <p className="price"><strong>{money(price.msrpCents)}</strong><span className="muted small">retail</span></p>;
  return (
    <p className="price">
      <strong>{money(price.cents)}{price.state === "ESTIMATED" && <span className="est"> est.</span>}</strong>
      {price.savingsCents > 0 && <s><span className="sr">Retail </span>{money(price.msrpCents)}</s>}
    </p>
  );
}

export function ProductCard({ card, saved, eager }: { card: Card; saved: boolean; eager?: boolean }) {
  return (
    <article className="card">
      <Plate image={card.image} sizes="(min-width: 900px) 290px, (min-width: 640px) 33vw, 50vw" eager={eager} />
      <SaveButton productId={card.id} name={card.name} saved={saved} />
      <div className="card-copy">
        <p className="brand">{card.brand.name}</p>
        <h3><Link className="card-link" href={`/p/${card.slug}`}>{card.name}</Link></h3>
        <Price price={card.price} available={card.available} />
      </div>
    </article>
  );
}

export function Rail({ label, items, saved }: { label: string; items: Card[]; saved: Set<string> }) {
  return (
    <ul className="rail" role="list" aria-label={label}>
      {items.map((c) => <li key={c.id}><ProductCard card={c} saved={saved.has(c.id)} /></li>)}
    </ul>
  );
}

export function Grid({ items, saved, className = "" }: { items: Card[]; saved: Set<string>; className?: string }) {
  return (
    <ul className={`grid ${className}`} role="list">
      {items.map((c, i) => <li key={c.id}><ProductCard card={c} saved={saved.has(c.id)} eager={i < 4} /></li>)}
    </ul>
  );
}
