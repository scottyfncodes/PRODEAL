import type { Metadata } from "next";
import Link from "next/link";
import { CartQuantity, LineActions } from "@/components/BagButtons";
import { Plate } from "@/components/Photo";
import { Price } from "@/components/ProductCard";
import { Sums } from "@/components/Sums";
import { requireUser } from "@/lib/auth";
import { cartOf } from "@/lib/catalog";
import { cartTotals } from "@/lib/pricing";
import { freshenQuietly } from "@/lib/retail-sync";

export const metadata: Metadata = { title: "Cart" };

export default async function Cart() {
  const me = await requireUser();
  await freshenQuietly({ cartItems: { some: { userId: me.id } } });
  const lines = await cartOf(me.id);
  if (!lines.length) {
    return (
      <div className="wrap page"><h1>Cart</h1>
        <div className="empty"><h2>Room for plenty in here</h2><p>Add what you like. Nothing is charged through the shop, and every price is confirmed with you first.</p><Link className="btn" href="/shop">Browse the shop</Link></div>
      </div>
    );
  }
  const t = cartTotals(lines);
  const gone = lines.some((l) => l.gone);
  return (
    <div className="wrap page">
      <h1>Cart</h1>
      <div className="split">
        <ul className="lines" role="list">
          {lines.map((l) => (
            <li className="line" key={l.id}>
              <Link href={`/p/${l.card.slug}`} tabIndex={-1} aria-hidden="true"><Plate image={l.card.image} sizes="120px" /></Link>
              <div className="line-copy">
                <p className="muted small">{l.card.brand.name}</p>
                <Link className="title" href={`/p/${l.card.slug}`}>{l.card.name}</Link>
                {(l.color || l.size) && <p className="muted">{[l.color, l.size && `Size ${l.size}`].filter(Boolean).join(", ")}</p>}
                <Price price={l.card.price} available={!l.gone} />
                <div className="line-foot">
                  {!l.gone && <CartQuantity id={l.id} name={l.card.name} quantity={l.quantity} />}
                  <LineActions id={l.id} name={l.card.name} />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <div className="panel">
          <Sums totals={t} shippingCents={null} taxCents={null} totalCents={t.subtotalCents} final={false} />
          {gone ? <p className="notice bad">Something here is no longer available. Remove it to continue.</p> : <Link className="btn wide" href="/checkout">Continue</Link>}
          <p className="muted small">You pay nothing now. Prices, stock, shipping and tax are confirmed with you first.</p>
        </div>
      </div>
    </div>
  );
}
