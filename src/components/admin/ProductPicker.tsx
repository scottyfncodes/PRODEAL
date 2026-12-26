"use client";

import { useState } from "react";
import { Icon } from "../icons";

interface Item { id: string; label: string }

/** Search, tap to add, tap to move up. The first products are the ones the home page shows. */
export function ProductPicker({ all, initial }: { all: Item[]; initial: Item[] }) {
  const [chosen, setChosen] = useState(initial), [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? all.filter((p) => !chosen.some((c) => c.id === p.id) && words.every((w) => p.label.toLowerCase().includes(w))).slice(0, 8) : [];
  const up = (i: number) => setChosen(chosen.map((c, n) => (n === i - 1 ? chosen[i] : n === i ? chosen[i - 1] : c)));
  return (
    <div className="field">
      <label htmlFor="find-product">Products</label>
      <input id="find-product" type="search" value={q} placeholder="Search to add one" autoComplete="off" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (hits[0]) { setChosen([...chosen, hits[0]]); setQ(""); } } }} />
      {words.length > 0 && <ul className="picker-hits" role="list">{hits.length ? hits.map((p) => <li key={p.id}><button type="button" onClick={() => { setChosen([...chosen, p]); setQ(""); }}><Icon name="plus" size={16} />{p.label}</button></li>) : <li className="muted small">Nothing in the shop matches.</li>}</ul>}
      <ol className="rows picker" role="list">
        {chosen.map((c, i) => (
          <li key={c.id}>
            <input type="hidden" name="product" value={c.id} />
            <span>{c.label}</span>
            <button type="button" className="icon-btn turn" aria-label={`Move ${c.label} up`} disabled={i === 0} onClick={() => up(i)}><Icon name="down" size={18} /></button>
            <button type="button" className="icon-btn" aria-label={`Take ${c.label} out`} onClick={() => setChosen(chosen.filter((x) => x.id !== c.id))}><Icon name="close" size={16} /></button>
          </li>
        ))}
      </ol>
    </div>
  );
}
