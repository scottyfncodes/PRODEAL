"use client";

import { useOptimistic, useState, useTransition } from "react";
import { moveToCart, moveToSaved, setList, setQuantity } from "@/app/actions/shop";
import { Icon } from "./icons";

export function CartQuantity({ id, name, quantity }: { id: string; name: string; quantity: number }) {
  const [shown, show] = useOptimistic(quantity);
  const [, start] = useTransition();
  const to = (n: number) => start(async () => { show(n); await setQuantity(id, n); });
  return (
    <div className="stepper" role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" aria-label={shown === 1 ? `Remove ${name}` : "One fewer"} onClick={() => to(shown - 1)}><Icon name="minus" size={18} /></button>
      <output aria-live="polite">{shown}</output>
      <button type="button" aria-label="One more" disabled={shown >= 20} onClick={() => to(shown + 1)}><Icon name="plus" size={18} /></button>
    </div>
  );
}

export function LineActions({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="line-actions">
      <button type="button" className="text-btn small" disabled={pending} onClick={() => start(() => moveToSaved(id))}>Save for later<span className="sr">: {name}</span></button>
      <button type="button" className="text-btn small" disabled={pending} onClick={() => start(() => setQuantity(id, 0))}>Remove<span className="sr"> {name}</span></button>
    </div>
  );
}

export function MoveToCart({ productId }: { productId: string }) {
  const [pending, start] = useTransition();
  return <button type="button" className="btn quiet small" disabled={pending} onClick={() => start(() => moveToCart(productId))}>{pending ? "Moving" : "Move to cart"}</button>;
}

export function ListPicker({ id, name, list, lists }: { id: string; name: string; list: string; lists: string[] }) {
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const put = (to: string) => start(async () => { await setList(id, to); setAdding(false); });
  if (adding) {
    return (
      <form className="new-list" onSubmit={(e) => { e.preventDefault(); put(String(new FormData(e.currentTarget).get("list") ?? "")); }}>
        <label className="sr" htmlFor={`list-${id}`}>Name the new list</label>
        <input id={`list-${id}`} name="list" type="text" maxLength={40} placeholder="List name" autoFocus required />
        <button className="btn small" disabled={pending}>Add</button>
      </form>
    );
  }
  return (
    <label><span className="sr">List for {name}</span>
      <select value={list} disabled={pending} onChange={(e) => (e.target.value === "+" ? setAdding(true) : put(e.target.value))}>
        <option value="">No list</option>
        {lists.map((l) => <option key={l} value={l}>{l}</option>)}
        <option value="+">New list</option>
      </select>
    </label>
  );
}
