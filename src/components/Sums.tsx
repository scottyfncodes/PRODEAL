import type { ReactNode } from "react";
import { moneyExact } from "@/lib/money";
import type { Totals } from "@/lib/pricing";
import { plural } from "@/lib/text";

/** The money, spelled out the same way in the cart, at checkout and on an order. */
export function Sums({ totals: t, shippingCents, taxCents, totalCents, final, children }: {
  totals: Totals; shippingCents: number | null; taxCents: number | null; totalCents: number; final: boolean; children?: ReactNode;
}) {
  return (
    <dl className="sums">
      <div><dt>Retail value</dt><dd>{moneyExact(t.retailCents)}</dd></div>
      {t.savingsCents > 0 && <div className="save-row"><dt>{final ? "Your discount" : "Estimated discount"}</dt><dd>&minus;{moneyExact(t.savingsCents)}</dd></div>}
      {t.unpricedLines > 0 && <div><dt>Still to be priced</dt><dd>{plural(t.unpricedLines, "item")}</dd></div>}
      <div><dt>Shipping</dt><dd>{shippingCents === null ? "To be confirmed" : shippingCents === 0 ? "Free" : moneyExact(shippingCents)}</dd></div>
      <div><dt>Tax</dt><dd>{taxCents === null ? "To be confirmed" : moneyExact(taxCents)}</dd></div>
      <div className="total"><dt>{final ? "Total" : "Estimated total"}</dt><dd>{moneyExact(totalCents)}</dd></div>
      {children}
    </dl>
  );
}
