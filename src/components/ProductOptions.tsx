"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { addToCart } from "@/app/actions/shop";
import { Result } from "./forms";
import { Icon } from "./icons";
import { SaveButton } from "./SaveButton";

interface Variant { size: string; color: string; available: boolean }

export function ProductOptions({ productId, name, sizes, colors, variants, available, saved }: {
  productId: string; name: string; sizes: string[]; colors: string[]; variants: Variant[]; available: boolean; saved: boolean;
}) {
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : "");
  const [color, setColor] = useState(colors.length === 1 ? colors[0] : "");
  const [quantity, setQuantity] = useState(1);
  const [state, run, pending] = useActionState(addToCart, {});
  const [toast, setToast] = useState<number>();
  useEffect(() => {
    if (!state.done) return;
    setToast(state.at);
    const t = setTimeout(() => setToast(undefined), 5000);
    return () => clearTimeout(t);
  }, [state]);

  // The gallery sits beside this form, not inside it. Without a photo of that color it stays where it is.
  const showPhoto = (c: string) => {
    const photo = document.querySelector<HTMLElement>(`.gallery [data-color="${CSS.escape(c)}"]`);
    photo?.parentElement?.scrollTo({ left: photo.offsetLeft, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  // A choice is offered when it exists with whatever is already chosen.
  const can = (s: string, c: string) => variants.some((v) => v.available && (!s || v.size === s) && (!c || v.color === c));
  const group = (legend: string, field: string, options: string[], value: string, set: (v: string) => void, ok: (v: string) => boolean) =>
    options.length > 0 && (
      <fieldset>
        <legend className="legend">{legend} <span>{value}</span></legend>
        <div className="swatches">
          {options.map((o) => <label className="pill" key={o}><input type="radio" name={field} value={o} checked={value === o} disabled={!ok(o)} onChange={() => set(o)} /><span>{o}</span></label>)}
        </div>
      </fieldset>
    );

  return (
    <form action={run} className="options">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="quantity" value={quantity} />
      {group("Color", "color", colors, color, (c) => { setColor(c); showPhoto(c); if (size && !can(size, c)) setSize(""); }, (c) => can("", c))}
      {group("Size", "size", sizes, size, setSize, (s) => can(s, color))}
      {available && (
        <div>
          <p className="legend" id="qty">Quantity</p>
          <div className="stepper" role="group" aria-labelledby="qty">
            <button type="button" aria-label="One fewer" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}><Icon name="minus" size={18} /></button>
            <output aria-live="polite">{quantity}</output>
            <button type="button" aria-label="One more" disabled={quantity === 20} onClick={() => setQuantity(quantity + 1)}><Icon name="plus" size={18} /></button>
          </div>
        </div>
      )}
      {state.error && <Result state={state} />}
      <div className="buybar">
        <SaveButton productId={productId} name={name} saved={saved} />
        <button className="btn" disabled={!available || pending}>{!available ? "Not available" : pending ? "Adding" : "Add to cart"}</button>
      </div>
      {toast && <div className="toast" role="status" key={toast}>{state.done}<Link href="/cart">View cart</Link></div>}
    </form>
  );
}
