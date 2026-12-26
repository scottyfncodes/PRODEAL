"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { FavoriteButton } from "./FavoriteButton";
import { Icon } from "./icons";
import { Logo } from "./Logo";

export interface DirectoryBrand { id: string; slug: string; name: string; logoUrl: string | null; deal: string; categories: string[]; favorite: boolean }

const plain = (s: string) => s.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

/** The whole directory is on the page already, so searching and filtering never wait for a signal. */
export function Directory({ brands, categories }: { brands: DirectoryBrand[]; categories: { slug: string; name: string }[] }) {
  const start = useSearchParams();
  const [q, setQ] = useState(start.get("q") ?? ""), [category, setCategory] = useState(start.get("category") ?? ""), [saved, setSaved] = useState(start.get("saved") === "1");
  const looked = useDeferredValue(q);

  // Kept in the address, so going back from a brand lands where you were.
  const keep = (next: { q?: string; category?: string; saved?: boolean }) => {
    const now = { q, category, saved, ...next };
    setQ(now.q); setCategory(now.category); setSaved(now.saved);
    const params = new URLSearchParams({ ...(now.q.trim() && { q: now.q.trim() }), ...(now.category && { category: now.category }), ...(now.saved && { saved: "1" }) }).toString();
    window.history.replaceState(null, "", params ? `/?${params}` : "/");
  };

  const word = plain(looked);
  const names = new Map(categories.map((c) => [c.slug, c.name]));
  const hits = brands.filter((b) => (!word || plain(b.name).includes(word)) && (!category || b.categories.includes(category)) && (!saved || b.favorite));
  const narrowed = Boolean(word || category || saved);

  return (
    <>
      <div className="searchbar">
        <Icon name="search" size={19} />
        <label className="sr" htmlFor="find-brand">Search brands</label>
        <input id="find-brand" type="search" placeholder="Search brands" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" value={q} onChange={(e) => keep({ q: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      </div>
      <div className="filters" role="group" aria-label="Show">
        <button type="button" className="chip" aria-pressed={saved} onClick={() => keep({ saved: !saved })}><Icon name="heart" size={16} />Favorites</button>
        {categories.map((c) => <button type="button" className="chip" key={c.slug} aria-pressed={category === c.slug} onClick={() => keep({ category: category === c.slug ? "" : c.slug })}>{c.name}</button>)}
      </div>
      <p className="muted small tally" role="status">{narrowed ? `${hits.length} of ${brands.length} brands` : `${brands.length} ${brands.length === 1 ? "brand" : "brands"}, each one checked by hand`}</p>
      {hits.length > 0 ? (
        <ul className="grid" role="list">
          {hits.map((b, i) => (
            <li className="card" key={b.id}>
              <Logo name={b.name} url={b.logoUrl} eager={i < 8} />
              <div className="card-copy">
                <div>
                  <Link href={`/brands/${b.slug}`} className="card-link">{b.name}</Link>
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
          <p>{saved && !word && !category ? "Tap the heart on a brand and it waits for you here." : "No brand here matches that. You can still ask for something from it."}</p>
          <div className="pair">
            <button type="button" className="btn quiet small" onClick={() => keep({ q: "", category: "", saved: false })}>Show every brand</button>
            {!(saved && !word && !category) && <Link className="btn small" href="/request">Ask anyway</Link>}
          </div>
        </div>
      )}
    </>
  );
}
