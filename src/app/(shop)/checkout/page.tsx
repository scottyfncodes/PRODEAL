import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { sendOrder } from "@/app/actions/shop";
import { ActionForm } from "@/components/forms";
import { Plate } from "@/components/Photo";
import { Sums } from "@/components/Sums";
import { requireUser } from "@/lib/auth";
import { cartOf } from "@/lib/catalog";
import { moneyExact } from "@/lib/money";
import { cartTotals } from "@/lib/pricing";
import { freshenQuietly } from "@/lib/retail-sync";

export const metadata: Metadata = { title: "Review your order" };

export default async function Checkout() {
  const me = await requireUser();
  await freshenQuietly({ cartItems: { some: { userId: me.id } } });
  const lines = await cartOf(me.id);
  if (!lines.length || lines.some((l) => l.gone)) redirect("/cart");
  const t = cartTotals(lines);
  return (
    <div className="wrap page">
      <h1>Review your order</h1>
      <div className="split">
        <ul className="lines tight" role="list">
          {lines.map((l) => (
            <li className="line" key={l.id}>
              <Plate image={l.card.image} sizes="70px" />
              <div className="line-copy">
                <p className="title">{l.card.name}</p>
                <p className="muted">{[l.card.brand.name, l.color, l.size && `Size ${l.size}`, `Qty ${l.quantity}`].filter(Boolean).join(", ")}</p>
                <p className="num">{l.card.price.cents === null ? "To be priced" : `${moneyExact(l.card.price.cents * l.quantity)}${l.card.price.state === "ESTIMATED" ? " est." : ""}`}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="panel">
          <Sums totals={t} shippingCents={null} taxCents={null} totalCents={t.subtotalCents} final={false} />
          <ActionForm action={sendOrder} submit="Send order request" busy="Sending" buttonClass="btn wide">
            <input type="hidden" name="key" value={randomUUID()} />
            <label className="field"><span>Anything to add?</span><textarea name="note" maxLength={1000} placeholder="Second-choice color, a date you need it by" /></label>
            <p className="notice">This is a request, so nothing is charged. You&rsquo;ll get a final total to approve once prices and stock are confirmed, and you pay directly after that.</p>
          </ActionForm>
        </div>
      </div>
    </div>
  );
}
