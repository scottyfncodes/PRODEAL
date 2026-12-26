"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { findLogos, nameInstead } from "@/app/actions/admin";
import type { LogoResult } from "@/lib/logos";
import { Logo } from "../Logo";

/** `url` is null until one is found, and empty when the owner prefers the name. */
interface Brand { id: string; name: string; url: string | null; site: boolean }
const AT_ONCE = 8;
const WHY = { away: "Its site didn’t answer", other: "Check its website", none: "None it could read" };

/** Finds every missing logo in one go, and shows the lot on their plates, just as the directory will. */
export function LogoWall({ brands }: { brands: Brand[] }) {
  const router = useRouter();
  const [seen, setSeen] = useState<Record<string, Omit<LogoResult, "id">>>({});
  const [run, setRun] = useState<{ done: number; of: number } | null>(null), [note, setNote] = useState("");
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const urlOf = (b: Brand) => seen[b.id]?.url ?? b.url;
  const have = brands.filter((b) => urlOf(b)), without = brands.filter((b) => !urlOf(b));
  const wanted = without.filter((b) => b.site && urlOf(b) === null);

  const tried = wanted.some((b) => seen[b.id]?.missing);

  const find = async () => {
    const ids = wanted.map((b) => b.id);
    let found = 0;
    setNote(""); setRun({ done: 0, of: ids.length });
    try {
      for (let i = 0; i < ids.length && open.current; i += AT_ONCE) {
        const got = await findLogos(ids.slice(i, i + AT_ONCE));
        found += got.filter((g) => g.url).length;
        setSeen((s) => ({ ...s, ...Object.fromEntries(got.map(({ id, ...rest }) => [id, rest])) }));
        setRun({ done: Math.min(i + AT_ONCE, ids.length), of: ids.length });
      }
      setNote(found === ids.length ? "Every one was found." : found ? `${found} found. The rest go by name until you add one.` : "None found. Brands go by name until you add one.");
    } catch { setNote("It stopped partway. What was found is saved. Tap again to carry on."); }
    setRun(null);
    router.refresh();
  };
  const drop = async (id: string) => {
    const before = seen[id];
    setSeen((s) => ({ ...s, [id]: { url: "" } }));
    try { await nameInstead(id); } catch { setSeen((s) => ({ ...s, [id]: before ?? {} })); setNote("That didn’t go through. Try again."); }
  };

  return (
    <>
      {(run || wanted.length > 0) && (
        <div className="hunt">
          <button type="button" className="btn" disabled={Boolean(run)} onClick={find}>{run ? "Looking" : `${tried ? "Try" : "Find"} ${wanted.length} ${tried ? "again" : wanted.length === 1 ? "logo" : "logos"}`}</button>
          <p className="muted small">{run ? `${run.done} of ${run.of} checked. Keep this page open.` : `${wanted.length > 40 ? "Takes a few minutes. " : ""}Keep this page open.`}</p>
          {run && <progress value={run.done} max={run.of} aria-label="Brands checked" />}
        </div>
      )}
      <p className={note ? "notice good added" : "sr"} role="status">{note}</p>
      {have.length > 0 && (
        <ul className="grid wall" role="list">
          {have.map((b) => (
            <li key={b.id}>
              <Logo name={b.name} url={urlOf(b)} />
              <Link className="link" href={`/admin/brands/${b.id}`}>{b.name}</Link>
              <button type="button" className="text-btn small" disabled={Boolean(run)} onClick={() => drop(b.id)}>Use the name<span className="sr"> for {b.name}</span></button>
            </li>
          ))}
        </ul>
      )}
      {without.length > 0 && !run && (tried || have.length > 0) && (
        <section className="block">
          <h2>Shown by name</h2>
          <ul className="rows todo" role="list">{without.map((b) => <li key={b.id}><Link className="row" href={`/admin/brands/${b.id}`}><span><strong>{b.name}</strong>{seen[b.id]?.missing && <><br /><span className="muted small">{WHY[seen[b.id].missing!]}</span></>}</span><span className="go">Add</span></Link></li>)}</ul>
        </section>
      )}
    </>
  );
}
