"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { leave, useReturn } from "@/lib/place";
import { plural } from "@/lib/text";
import { Icon } from "../icons";
import { Checklist, type CheckRow } from "./Checklist";

export interface BrandRow extends CheckRow { state: "check" | "live" | "hidden"; stale: boolean; programId: string | null }

const TABS = [["check", "To confirm"], ["live", "Live"], ["hidden", "Hidden"]] as const;

/** Every brand on one page, so finding one never waits. The ones to confirm are grouped by the account they're checked in. */
export function BrandList({ brands, programs }: { brands: BrandRow[]; programs: { id: string; name: string }[] }) {
  const groups = [...programs, null]
    .map((p) => ({ p, brands: brands.filter((b) => b.state === "check" && b.programId === (p?.id ?? null)) }))
    .filter((g) => g.brands.length > 0);
  const waiting = groups.reduce((n, g) => n + g.brands.length, 0);
  const count = (s: BrandRow["state"]) => (s === "check" ? waiting : brands.filter((b) => b.state === s).length);
  const start = useSearchParams();
  const [{ tab, q }, setLooking] = useState<{ tab: BrandRow["state"]; q: string }>(() => ({ tab: TABS.find(([s]) => s === start.get("tab"))?.[0] ?? (waiting ? "check" : "live"), q: start.get("q") ?? "" }));
  // Kept in the address, so going back from a brand lands where you were.
  const keep = (now: { tab: BrandRow["state"]; q: string }) => {
    setLooking(now);
    window.history.replaceState(null, "", `?${new URLSearchParams({ tab: now.tab, ...(now.q.trim() && { q: now.q.trim() }) })}`);
  };
  useReturn();
  const idOf = (g: (typeof groups)[number]) => g.p?.id ?? "none";
  const [opened, setOpened] = useState<string[]>(() => groups.slice(0, 1).map(idOf));
  const word = q.trim().toLowerCase();
  const rows = brands.filter((b) => (word ? b.state !== "check" && b.name.toLowerCase().includes(word) : b.state === tab && b.state !== "check"));
  const stale = word ? [] : rows.filter((b) => b.stale), hits = groups.filter((g) => !word || g.brands.some((b) => b.name.toLowerCase().includes(word)));
  const lists = word || tab === "check" ? hits : [];
  return (
    <>
      <div className="searchbar"><Icon name="search" size={19} /><label className="sr" htmlFor="q">Search brands</label><input id="q" type="search" value={q} onChange={(e) => keep({ tab, q: e.target.value })} placeholder="Search brands" autoComplete="off" /></div>
      <div className="tabline" role="group" aria-label="Show">{TABS.map(([s, label]) => <button type="button" key={s} aria-pressed={!word && tab === s} onClick={() => keep({ tab: s, q: "" })}>{label} <span className="muted num">{count(s)}</span></button>)}</div>
      {rows.length === 0 && lists.length === 0 && <p className="muted list-note">{word ? "No brand by that name." : tab === "check" ? "Every brand has been checked." : tab === "live" ? "None yet. Confirm a brand and it appears in the directory." : "Nothing is hidden."}</p>}
      {stale.length > 0 && <section className="again"><h2>Check these again</h2><p className="muted small">You last looked over a year ago.</p><Checklist brands={stale} word="" /></section>}
      {rows.length > stale.length && (
        <ul className="rows" role="list">
          {rows.filter((b) => !stale.includes(b)).map((b) => <li key={b.id}><Link className="row" href={`/admin/brands/${b.id}`} onClick={() => leave(`/admin/brands/${b.id}`)}><strong>{b.name}</strong><span className="small muted">{b.line}</span></Link></li>)}
        </ul>
      )}
      {/* Hidden, not removed, so ticks survive a search or a look at another tab. A search opens every group, then leaves them as they were. */}
      {groups.map((g) => (
        <details className="fold" key={idOf(g)} hidden={!lists.includes(g)} open={Boolean(word) || opened.includes(idOf(g))}
          onToggle={(e) => { const now = e.currentTarget.open; if (!word) setOpened((all) => (now ? [...new Set([...all, idOf(g)])] : all.filter((id) => id !== idOf(g)))); }}>
          <summary>{g.p?.name ?? "No program"}<small>{plural(g.brands.length, "brand")}</small></summary>
          <div>
            <Checklist brands={g.brands} word={word} />
          </div>
        </details>
      ))}
    </>
  );
}
