"use client";

import Link from "next/link";
import { useState } from "react";
import { confirmBrand } from "@/app/actions/admin";
import { ActionForm } from "../forms";
import { Icon } from "../icons";

export interface BrandRow { id: string; name: string; line: string; min: string; max: string; blocked: string; state: "check" | "live" | "hidden"; stale: boolean }

const TABS = [["check", "To confirm"], ["live", "Live"], ["hidden", "Hidden"]] as const;

/** Every brand on one page, so finding one never waits. Confirming takes a number and a tap. */
export function BrandList({ brands }: { brands: BrandRow[] }) {
  const count = (s: BrandRow["state"]) => brands.filter((b) => b.state === s).length;
  const [tab, setTab] = useState<BrandRow["state"]>(() => (count("check") ? "check" : "live")), [q, setQ] = useState("");
  const word = q.trim().toLowerCase();
  const rows = brands.filter((b) => (word ? b.name.toLowerCase().includes(word) : b.state === tab));
  return (
    <>
      <div className="searchbar"><Icon name="search" size={19} /><label className="sr" htmlFor="q">Search brands</label><input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brands" autoComplete="off" /></div>
      <div className="tabline" role="group" aria-label="Show">{TABS.map(([s, label]) => <button type="button" key={s} aria-pressed={!word && tab === s} onClick={() => { setQ(""); setTab(s); }}>{label} <span className="muted num">{count(s)}</span></button>)}</div>
      {rows.length === 0 && <p className="muted list-note">{word ? "No brand by that name." : tab === "check" ? "Every brand has been checked." : tab === "live" ? "None yet. Confirm a brand and it appears in the directory." : "Nothing is hidden."}</p>}
      <ul className="rows" role="list">
        {rows.map((b) => (
          <li key={b.id} className={b.state === "check" || b.stale ? "vet" : undefined}>
            <Link className="row" href={`/admin/brands/${b.id}`}><strong>{b.name}</strong><span className={`small ${b.stale ? "gone" : "muted"}`}>{b.line}</span></Link>
            {(b.state === "check" || b.stale) && (b.blocked ? <Link className="go small" href="/admin/programs">{b.blocked}</Link> : (
              <ActionForm action={confirmBrand.bind(null, b.id)} submit="Confirm" busy="Saving" buttonClass="btn small" className="quick">
                <label><span className="sr">{b.name}, percent off</span><input name="min" type="text" inputMode="decimal" defaultValue={b.min} placeholder="%" required /></label>
                <span className="muted" aria-hidden="true">to</span>
                <label><span className="sr">{b.name}, up to percent, if it varies</span><input name="max" type="text" inputMode="decimal" defaultValue={b.max} placeholder="%" /></label>
              </ActionForm>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
