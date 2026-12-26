"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { leave, useReturn } from "@/lib/place";
import { indexBrands, kindsIn, kindSlug, making, search } from "@/lib/search";
import { plural } from "@/lib/text";
import { FavoriteButton } from "./FavoriteButton";
import { Icon } from "./icons";
import { Logo } from "./Logo";

export interface DirectoryBrand { id: string; slug: string; name: string; logoUrl: string | null; deal: string; categories: string[]; keywords: string[]; favorite: boolean }
interface Looking { q: string; category: string; kind: string; saved: boolean }

/** Coming back to a row that swipes, what was picked is in sight. */
const showPicked = (row: HTMLDivElement | null) => {
  const picked = row && [...row.querySelectorAll('[aria-pressed="true"]')].pop()?.getBoundingClientRect();
  if (picked) row.scrollLeft += picked.left + picked.width / 2 - window.innerWidth / 2;
};

/** The whole directory is on the page already, so searching and filtering never wait for a signal. */
export function Directory({ brands, categories }: { brands: DirectoryBrand[]; categories: { slug: string; name: string }[] }) {
  const start = useSearchParams();
  const [{ q, category, kind, saved }, setLooking] = useState<Looking>(() => ({ q: start.get("q") ?? "", category: start.get("category") ?? "", kind: start.get("kind") ?? "", saved: start.get("saved") === "1" }));
  const looked = useDeferredValue(q).trim();
  useReturn();

  // Kept in the address, so going back from a brand lands where you were.
  const keep = (next: Partial<Looking>) => {
    const now = { q, category, kind, saved, ...next };
    setLooking(now);
    const params = new URLSearchParams({ ...(now.q.trim() && { q: now.q.trim() }), ...(now.category && { category: now.category }), ...(now.kind && { kind: now.kind }), ...(now.saved && { saved: "1" }) }).toString();
    window.history.replaceState(null, "", params ? `/?${params}` : "/");
  };

  // On a slow signal someone can type before the page is listening. Catch up with what they typed.
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const typed = box.current?.value;
    if (typed && typed !== q) keep({ q: typed });
  }, []);

  const index = useMemo(() => indexBrands(brands), [brands]);
  const answers = useMemo(() => search(index, looked), [index, looked]);
  const kinds = useMemo(() => (category ? kindsIn(index, category) : []), [index, category]);
  // An old link can name a kind that's no longer offered. Then it's just the category.
  const makers = useMemo(() => (kinds.some((k) => kindSlug(k) === kind) ? making(index, kind) : null), [index, kinds, kind]);
  const names = new Map(categories.map((c) => [c.slug, c.name]));
  // Typed words set the order. Without them, whoever is best known for the kind comes first.
  const inOrder = makers && !looked ? makers : makers ? answers.filter((b) => makers.includes(b)) : answers;
  const hits = inOrder.filter((b) => (!category || b.categories.includes(category)) && (!saved || b.favorite));
  const narrowed = Boolean(looked || category || saved), elsewhere = Boolean(looked && (category || saved) && answers.length);

  return (
    <>
      <div className="searchbar">
        <Icon name="search" size={19} />
        <label className="sr" htmlFor="find-brand">Search brands, by name or by what they make</label>
        <input ref={box} id="find-brand" type="search" placeholder="Backpacks, skiing or a brand" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" value={q} onChange={(e) => {
          // The first letter brings the results up from below the fold.
          if (!q) e.target.parentElement?.scrollIntoView();
          keep({ q: e.target.value });
        }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      </div>
      <div className="filters" ref={showPicked}>
        <div className="two" role="group" aria-label="Show">
          <button type="button" className="chip" aria-pressed={saved} onClick={() => keep({ saved: !saved })}><Icon name="heart" size={16} />Favorites</button>
          {categories.map((c) => <button type="button" className="chip" key={c.slug} aria-pressed={category === c.slug} onClick={() => keep({ category: category === c.slug ? "" : c.slug, kind: "" })}>{c.name}</button>)}
        </div>
      </div>
      {kinds.length > 0 && (
        <div className="filters kinds" key={category} ref={showPicked}>
          <div role="group" aria-label={`In ${names.get(category)}`}>
            {kinds.map((k) => { const slug = kindSlug(k); return <button type="button" key={slug} aria-pressed={kind === slug} onClick={() => keep({ kind: kind === slug ? "" : slug })}>{k.name}</button>; })}
          </div>
        </div>
      )}
      <p className="muted small tally" role="status">{narrowed ? `${hits.length} of ${brands.length} brands` : plural(brands.length, "brand")}</p>
      {hits.length > 0 ? (
        <ul className="grid" role="list">
          {hits.map((b, i) => (
            <li className="card" key={b.id}>
              <Logo name={b.name} url={b.logoUrl} eager={i < 8} />
              <div className="card-copy">
                <div>
                  <Link href={`/brands/${b.slug}`} className="card-link" onClick={() => leave(`/brands/${b.slug}`)}>{b.name}</Link>
                  <p className="card-deal">{b.deal}</p>
                  {b.categories.length > 0 && <p>{b.categories.slice(0, 2).map((s) => names.get(s)).join(", ")}</p>}
                </div>
                <FavoriteButton id={b.id} name={b.name} on={b.favorite} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>{saved && !looked && !category ? "Tap the heart on a brand and it waits for you here." : elsewhere ? `Nothing matches that in ${saved ? "your favorites" : names.get(category) ?? "here"}. There’s more in the whole directory.` : "No brand here matches that. You can still ask for something from it."}</p>
          <div className="pair">
            {elsewhere && <button type="button" className="btn small" onClick={() => keep({ category: "", kind: "", saved: false })}>Search every brand</button>}
            <button type="button" className="btn quiet small" onClick={() => keep({ q: "", category: "", kind: "", saved: false })}>Show every brand</button>
            {!elsewhere && !(saved && !looked && !category) && <Link className="btn small" href="/request">Ask anyway</Link>}
          </div>
        </div>
      )}
    </>
  );
}
