"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { confirmBrands } from "@/app/actions/admin";
import type { FormState } from "@/lib/forms";
import { plural } from "@/lib/text";
import { Result } from "../forms";

export interface CheckRow { id: string; name: string; line: string; min: string; max: string }
interface Mark { on: boolean; min: string; max: string }

/** Tick what can be bought, type a discount where it's known, confirm the lot. `ways` asks how they're bought when their own program is no use. */
export function Checklist({ brands, word, ways }: { brands: CheckRow[]; word: string; ways?: { id: string; name: string }[] }) {
  const [marks, setMarks] = useState<Record<string, Mark>>({}), [same, setSame] = useState(""), [through, setThrough] = useState("");
  const [state, setState] = useState<FormState>({}), [busy, start] = useTransition();
  const of = (b: CheckRow): Mark => marks[b.id] ?? { on: false, min: b.min, max: b.max };
  const set = (rows: CheckRow[], next: (m: Mark) => Partial<Mark>) => setMarks((all) => ({ ...all, ...Object.fromEntries(rows.map((b) => { const m = all[b.id] ?? { on: false, min: b.min, max: b.max }; return [b.id, { ...m, ...next(m) }]; })) }));
  const shown = brands.filter((b) => !word || b.name.toLowerCase().includes(word));
  const ticked = brands.filter((b) => of(b).on), every = shown.length > 0 && shown.every((b) => of(b).on);

  const confirm = () => start(async () => {
    try {
      const result = await confirmBrands(ticked.map((b) => ({ id: b.id, min: of(b).min, max: of(b).max })), ways ? through : null);
      setState(result);
      if (result.done) setMarks({});
    } catch (error) {
      unstable_rethrow(error);
      setState({ error: "That didn’t go through. Your ticks are still here, so try again.", at: Date.now() });
    }
  });

  return (
    <form className="checklist" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
      <div className="fill">
        <label className="check"><input type="checkbox" checked={every} onChange={() => set(shown, () => ({ on: !every }))} />{word ? "Tick these" : "Tick them all"}</label>
        <span className="same">
          <label><span className="sr">Percent off for every ticked brand</span><input type="text" inputMode="decimal" placeholder="%" value={same} onChange={(e) => setSame(e.target.value)} /></label>
          <button type="button" className="text-btn small" disabled={!same.trim() || !ticked.length} onClick={() => set(ticked, () => ({ min: same.trim(), max: "" }))}>Use for all ticked</button>
        </span>
      </div>
      <ul className="rows" role="list">
        {shown.map((b) => {
          const m = of(b);
          return (
            <li key={b.id} className="tick">
              <label className="check"><input type="checkbox" checked={m.on} onChange={(e) => set([b], () => ({ on: e.target.checked }))} /><span>{b.name}</span></label>
              <span className="nums">
                <input aria-label={`${b.name}, percent off`} type="text" inputMode="decimal" placeholder="%" value={m.min} onChange={(e) => set([b], () => ({ min: e.target.value, on: true }))} />
                <span className="muted small" aria-hidden="true">to</span>
                <input aria-label={`${b.name}, up to percent, if it varies`} type="text" inputMode="decimal" placeholder="%" value={m.max} onChange={(e) => set([b], () => ({ max: e.target.value, on: true }))} />
              </span>
              <p className="muted small"><Link className="link" href={`/admin/brands/${b.id}`}>Details<span className="sr"> of {b.name}</span></Link>{b.line && <> {b.line}</>}</p>
            </li>
          );
        })}
      </ul>
      <Result state={state} />
      {ticked.length > 0 && (
        <div className="bar">
          {ways && <label className="field"><span>How you buy them</span><select required value={through} onChange={(e) => setThrough(e.target.value)}><option value="" disabled>Choose</option>{ways.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}<option value="none">Another way, no program</option></select></label>}
          <p className="small">You checked these in your own account. No discount typed means they show as &ldquo;Price on request&rdquo;.</p>
          <button type="submit" className="btn" disabled={busy}>{busy ? "Saving" : `Confirm ${plural(ticked.length, "brand")}`}</button>
        </div>
      )}
    </form>
  );
}
