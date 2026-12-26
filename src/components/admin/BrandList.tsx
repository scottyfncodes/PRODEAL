"use client";

import Link from "next/link";
import { useState } from "react";
import type { RecipientPolicy } from "@prisma/client";
import { answerProgram } from "@/app/actions/admin";
import { plural } from "@/lib/text";
import { ActionForm } from "../forms";
import { Icon } from "../icons";
import { Checklist, type CheckRow } from "./Checklist";

export interface BrandRow extends CheckRow { state: "check" | "live" | "hidden"; stale: boolean; programId: string | null }
export interface BrandProgram { id: string; name: string; policy: RecipientPolicy; rules: string }

const TABS = [["check", "To confirm"], ["live", "Live"], ["hidden", "Hidden"]] as const;
const ANSWERS = [["ALLOWED", "Yes, for anything"], ["GIFTABLE_ONLY", "Only gifts, or friends and family events"], ["MEMBER_ONLY", "No, only for myself"]] as const;
const ORDER: RecipientPolicy[] = ["ALLOWED", "GIFTABLE_ONLY", "UNREVIEWED", "MEMBER_ONLY"];

/** Every brand on one page, so finding one never waits. The ones to confirm are grouped by the account they're checked in. */
export function BrandList({ brands, programs }: { brands: BrandRow[]; programs: BrandProgram[] }) {
  const usable = programs.filter((p) => p.policy === "ALLOWED" || p.policy === "GIFTABLE_ONLY");
  const groups = [...programs, null]
    .map((p) => ({ p, policy: p?.policy ?? "ALLOWED" as RecipientPolicy, brands: brands.filter((b) => b.state === "check" && b.programId === (p?.id ?? null)) }))
    .filter((g) => g.brands.length > 0)
    .sort((a, b) => ORDER.indexOf(a.policy) - ORDER.indexOf(b.policy));
  // What's only for the owner isn't waiting on anything.
  const waiting = groups.reduce((n, g) => n + (g.policy === "MEMBER_ONLY" ? 0 : g.brands.length), 0);
  const count = (s: BrandRow["state"]) => (s === "check" ? waiting : brands.filter((b) => b.state === s).length);
  const [tab, setTab] = useState<BrandRow["state"]>(() => (waiting ? "check" : "live")), [q, setQ] = useState("");
  const word = q.trim().toLowerCase();
  const rows = brands.filter((b) => (word ? b.state !== "check" && b.name.toLowerCase().includes(word) : b.state === tab && b.state !== "check"));
  const stale = word ? [] : rows.filter((b) => b.stale), hits = groups.filter((g) => !word || g.brands.some((b) => b.name.toLowerCase().includes(word)));
  const lists = word || tab === "check" ? hits : [];
  return (
    <>
      <div className="searchbar"><Icon name="search" size={19} /><label className="sr" htmlFor="q">Search brands</label><input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search brands" autoComplete="off" /></div>
      <div className="tabline" role="group" aria-label="Show">{TABS.map(([s, label]) => <button type="button" key={s} aria-pressed={!word && tab === s} onClick={() => { setQ(""); setTab(s); }}>{label} <span className="muted num">{count(s)}</span></button>)}</div>
      {rows.length === 0 && lists.length === 0 && <p className="muted list-note">{word ? "No brand by that name." : tab === "check" ? "Every brand has been checked." : tab === "live" ? "None yet. Confirm a brand and it appears in the directory." : "Nothing is hidden."}</p>}
      {stale.length > 0 && <section className="again"><h2>Check these again</h2><p className="muted small">You last looked over a year ago.</p><Checklist brands={stale} word="" /></section>}
      {rows.length > stale.length && (
        <ul className="rows" role="list">
          {rows.filter((b) => !stale.includes(b)).map((b) => <li key={b.id}><Link className="row" href={`/admin/brands/${b.id}`}><strong>{b.name}</strong><span className="small muted">{b.line}</span></Link></li>)}
        </ul>
      )}
      {/* Hidden, not removed, so ticks survive a search or a look at another tab. */}
      {groups.map((g, i) => (
        <details className="fold" key={g.p?.id ?? "none"} hidden={!lists.includes(g)} open={Boolean(word) || (i === 0 && g.policy !== "MEMBER_ONLY")}>
          <summary>{g.p?.name ?? "No program"}<small className={g.policy === "UNREVIEWED" ? "gone" : undefined}>{g.policy === "UNREVIEWED" ? "One question first" : g.policy === "MEMBER_ONLY" ? "Own use only" : "Ready to confirm"}<br />{plural(g.brands.length, "brand")}</small></summary>
          <div>
            {g.p?.rules && g.policy !== "ALLOWED" && <p className="rule">{g.p.rules}</p>}
            {g.policy === "UNREVIEWED" && g.p ? (
              <ActionForm action={answerProgram.bind(null, g.p.id)} submit="Save" busy="Saving">
                <fieldset><legend className="legend">Does {g.p.name} let you buy for family?</legend><div className="radio-list">{ANSWERS.map(([v, label]) => <label className="check" key={v}><input type="radio" name="policy" value={v} required />{label}</label>)}</div></fieldset>
              </ActionForm>
            ) : (
              <>
                {g.policy === "MEMBER_ONLY" && <p className="muted small">These stay out of the directory. If you can buy some of them another way, tick those and say how.</p>}
                <Checklist brands={g.brands} word={word} ways={g.policy === "MEMBER_ONLY" ? usable : undefined} />
              </>
            )}
          </div>
        </details>
      ))}
    </>
  );
}
