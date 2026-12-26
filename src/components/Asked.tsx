import type { GearRequest } from "@prisma/client";
import type { ReactNode } from "react";
import { money } from "@/lib/money";
import { quoteRows, rangeText } from "@/lib/pricing";
import { hostOf } from "@/lib/text";
import { Icon } from "./icons";

type Facts = Pick<GearRequest, "url" | "size" | "color" | "quantity" | "notes" | "retailCents" | "estLowCents" | "estHighCents">;

/** What was asked for, the same for both people. The owner's page puts a row of its own first. */
export function Asked({ request: r, children }: { request: Facts; children?: ReactNode }) {
  const each = r.quantity > 1 ? " each" : "";
  return (
    <dl className="specs">
      {children}
      {r.url && <div><dt>Product page</dt><dd><a className="link out" href={r.url} target="_blank" rel="noopener noreferrer">{hostOf(r.url)}<Icon name="out" size={14} /></a></dd></div>}
      {r.size && <div><dt>Size</dt><dd>{r.size}</dd></div>}
      {r.color && <div><dt>Color</dt><dd>{r.color}</dd></div>}
      <div><dt>Quantity</dt><dd>{r.quantity}</dd></div>
      {r.retailCents !== null && <div><dt>Listed price</dt><dd>{money(r.retailCents)}{each}</dd></div>}
      {r.estLowCents !== null && r.estHighCents !== null && <div><dt>Estimate</dt><dd>{rangeText(r.estLowCents, r.estHighCents)}{each}</dd></div>}
      {r.notes && <div><dt>Notes</dt><dd className="prose">{r.notes}</dd></div>}
    </dl>
  );
}

/** The confirmed price, line by line. */
export function Sums({ request: r }: { request: Pick<GearRequest, "quantity" | "priceCents" | "shippingCents" | "taxCents"> }) {
  if (r.priceCents === null) return null;
  const rows = quoteRows({ quantity: r.quantity, priceCents: r.priceCents, shippingCents: r.shippingCents ?? 0, taxCents: r.taxCents ?? 0 });
  return <dl className="sums">{rows.map(([label, amount]) => <div key={label} className={label === "Total" ? "total" : undefined}><dt>{label}</dt><dd>{amount}</dd></div>)}</dl>;
}
