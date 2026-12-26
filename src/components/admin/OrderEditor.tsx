"use client";

import { startTransition, useActionState, useState } from "react";
import type { FullOrder } from "@/lib/orders";
import { moneyExact, moneyInput, parseMoney } from "@/lib/money";
import type { FormState } from "@/lib/forms";
import { hostOf } from "@/lib/text";
import { Result } from "../forms";
import { Icon } from "../icons";
import { BuyWith, type Compared, type Program } from "./BuyWith";

type Order = Pick<FullOrder, "items" | "shippingCents" | "taxCents" | "message" | "status">;

/** Final prices, item by item, with the total kept in view as they're typed. */
export function OrderEditor({ order, live, programs, prices, action }: { order: Order; live: Set<string>; programs: Program[]; prices: Record<string, Compared[]>; action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, run, pending] = useActionState(action, {});
  const [rows, setRows] = useState(() => order.items.map((i) => ({ id: i.id, price: moneyInput(i.finalCents ?? i.quotedCents), cost: moneyInput(i.costCents), quantity: String(i.quantity), removed: i.removed })));
  const [shipping, setShipping] = useState(moneyInput(order.shippingCents)), [tax, setTax] = useState(moneyInput(order.taxCents));
  const set = (id: string, change: Partial<(typeof rows)[number]>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const kept = rows.filter((r) => !r.removed);
  const subtotal = kept.reduce((n, r) => n + (parseMoney(r.price) ?? 0) * (Number(r.quantity) || 0), 0);
  const total = subtotal + (parseMoney(shipping) ?? 0) + (parseMoney(tax) ?? 0);
  const missing = kept.some((r) => parseMoney(r.price) === null);

  return (
    <form action={run} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement); startTransition(() => run(f)); }}>
      <div className="lines">
        {order.items.map((i, n) => {
          const r = rows[n];
          return (
            <div className="item-edit" key={i.id} data-off={r.removed || undefined}>
              <input type="hidden" name="item" value={i.id} />
              <div className="line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div className={`plate ${i.imageUrl ? "" : "empty"}`}>{i.imageUrl ? <img src={i.imageUrl} alt="" loading="lazy" /> : <Icon name="mountain" />}</div>
                <div className="line-copy">
                  <p className="title">{i.name}{i.isSample && <span className="muted"> (sample)</span>}</p>
                  <p className="muted">{[i.brandName, i.color, i.size && `Size ${i.size}`].filter(Boolean).join(", ")}</p>
                  <p className="muted num">Retail {moneyExact(i.msrpCents)}{i.quotedCents !== null && `, ${i.quotedState === "CONFIRMED" ? "quoted" : "estimated"} ${moneyExact(i.quotedCents)}`}{i.sourceName && ` from ${i.sourceName}`}</p>
                  {i.sourceUrl && <a className="link" href={i.sourceUrl} target="_blank" rel="noopener noreferrer">{hostOf(i.sourceUrl)}</a>}
                  {i.productId && live.has(i.productId) && <a className="link" href={`/admin/products/${i.productId}/store`} target="_blank" rel="noopener noreferrer">Open it at the store</a>}
                </div>
              </div>
              <div className="fields">
                <label className="field"><span>Price each</span><input name={`price:${i.id}`} type="text" inputMode="decimal" value={r.price} disabled={r.removed} onChange={(e) => set(i.id, { price: e.target.value })} /></label>
                <label className="field"><span>Your cost</span><input name={`cost:${i.id}`} type="text" inputMode="decimal" value={r.cost} disabled={r.removed} placeholder="Optional" onChange={(e) => set(i.id, { cost: e.target.value })} /></label>
                <label className="field"><span>Qty</span><input name={`quantity:${i.id}`} type="number" inputMode="numeric" min={1} max={99} value={r.quantity} readOnly={r.removed} onChange={(e) => set(i.id, { quantity: e.target.value })} /></label>
              </div>
              <BuyWith id={i.id} value={i.buyWith} programs={programs} prices={prices[i.productId ?? ""]} disabled={r.removed} />
              <label className="check"><input type="checkbox" name={`removed:${i.id}`} checked={r.removed} onChange={(e) => set(i.id, { removed: e.target.checked })} />Can&rsquo;t get this one</label>
            </div>
          );
        })}
      </div>
      <div className="form after-items">
        <div className="row2">
          <label className="field"><span>Shipping</span><input name="shipping" type="text" inputMode="decimal" value={shipping} placeholder="0" onChange={(e) => setShipping(e.target.value)} /></label>
          <label className="field"><span>Tax</span><input name="tax" type="text" inputMode="decimal" value={tax} placeholder="0" onChange={(e) => setTax(e.target.value)} /></label>
        </div>
        <label className="field"><span>Message to the customer <span className="muted">(optional)</span></span><textarea name="message" maxLength={1000} defaultValue={order.message} /></label>
        <dl className="sums"><div className="total"><dt>Final total</dt><dd aria-live="polite">{missing ? "Price every item" : moneyExact(total)}</dd></div></dl>
        <Result state={state} />
        <div className="form-foot">
          <button className="btn" name="then" value="pay" disabled={pending}>{pending ? "Confirming" : order.status === "AWAITING_PAYMENT" ? "Update and resend" : "Confirm and ask for payment"}</button>
          {order.status === "REQUESTED" && <button className="text-btn" name="then" value="wait" disabled={pending}>Confirm only</button>}
        </div>
      </div>
    </form>
  );
}
