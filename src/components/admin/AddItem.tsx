"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/forms";
import type { FormState } from "@/lib/forms";
import { readListing } from "@/lib/listing";
import { moneyInput } from "@/lib/money";

/** One item from a program, typed in or filled from what the owner copied. The copied text stays in the browser: only the fields are sent. */
export function AddItem({ action, brands, prefill, sharing }: {
  action: (state: FormState, form: FormData) => Promise<FormState>; brands: string[];
  prefill: { url: string; brand: string; name: string }; sharing: "tagged" | "open" | "private";
}) {
  const box = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState("");

  function fill(text: string) {
    if (text.trim().length < 12) return setNote("");
    const l = readListing(text, brands);
    const found = { brand: l.brand, name: l.name, msrp: moneyInput(l.msrpCents), price: moneyInput(l.priceCents), sizes: l.sizes.join(", ") };
    const missing: string[] = [];
    for (const [key, value] of Object.entries(found)) {
      const field = box.current?.querySelector<HTMLInputElement>(`input[name="${key}"]`);
      if (field && value) field.value = value;
      else if (field && !field.value && key !== "sizes") missing.push({ brand: "brand", name: "name", msrp: "retail price", price: "your price" }[key]!);
    }
    setNote(missing.length ? `Filled in what it could. Still needed: ${missing.join(", ")}.` : "Filled in. Check it against the page.");
  }

  return (
    <div ref={box}>
      <ActionForm action={action} submit="Add item" busy="Adding" resetOnDone>
        <label className="field"><span>Paste the page&rsquo;s text <span className="muted">(optional)</span></span><textarea rows={3} onChange={(e) => fill(e.target.value)} placeholder="Copy the item’s page, paste it here" /><small className="hint" role="status">{note || "It fills in the rest. The text itself isn’t saved."}</small></label>
        <label className="field"><span>Link to it there</span><input name="url" type="url" inputMode="url" placeholder="https://" defaultValue={prefill.url} /><small className="hint">Only you see it</small></label>
        <label className="field"><span>Brand</span><input name="brand" type="text" list="brands" maxLength={80} autoComplete="off" defaultValue={prefill.brand} required /></label>
        <label className="field"><span>Name</span><input name="name" type="text" maxLength={160} defaultValue={prefill.name} required /></label>
        <div className="row2">
          <label className="field"><span>Retail price</span><input name="msrp" type="text" inputMode="decimal" required /></label>
          <label className="field"><span>Your price</span><input name="price" type="text" inputMode="decimal" required /></label>
        </div>
        <div className="row2">
          <label className="field"><span>Sizes</span><input name="sizes" type="text" placeholder="S, M, L" /></label>
          <label className="field"><span>Colors</span><input name="colors" type="text" placeholder="Black, Pine" /></label>
        </div>
        <label className="field"><span>Last day, if it ends</span><input name="until" type="date" /></label>
        {sharing === "tagged" ? (
          <div>
            <label className="check"><input type="checkbox" name="giftable" />It has the Giftable tag</label>
            <label className="check"><input type="checkbox" name="publish" />If it&rsquo;s giftable, put it in the shop</label>
          </div>
        ) : sharing === "private" ? <p className="muted small">This price stays with you. It never shows in the shop.</p> : <label className="check"><input type="checkbox" name="publish" />Put it in the shop</label>}
      </ActionForm>
    </div>
  );
}
