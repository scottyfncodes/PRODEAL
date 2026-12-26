import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { brandDirectory, type BrandCard } from "@/lib/catalog";
import { percent } from "@/lib/money";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Brands" };

export default async function Brands() {
  await requireUser();
  const brands = await brandDirectory();
  const letters = new Map<string, BrandCard[]>();
  // "The North Face" is filed under N, as in any index.
  for (const b of brands) {
    const sortName = b.name.replace(/^the\s+/i, "");
    const first = sortName[0].normalize("NFD")[0].toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : "#";
    letters.set(letter, [...(letters.get(letter) ?? []), b]);
  }
  const groups = [...letters].sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>Brands</h1>
        {brands.length > 0 && <p className="muted">{plural(brands.length, "brand")} on file. Don&rsquo;t see one? <Link className="link" href="/request">Ask about it</Link>.</p>}
      </div>
      {brands.length === 0 ? (
        <div className="empty"><h2>The directory is being built</h2><p>Know what you want already? Send a link to it.</p><Link className="btn" href="/request">Request an item</Link></div>
      ) : (
        <>
          {groups.length > 6 && <nav className="az" aria-label="Jump to a letter">{groups.map(([l]) => <a key={l} href={`#${l === "#" ? "num" : l}`}>{l}</a>)}</nav>}
          <div className="brand-list">
            {groups.map(([letter, list]) => (
              <section className="letter" key={letter} id={letter === "#" ? "num" : letter}>
                <h2>{letter}</h2>
                <ul role="list">{list.map((b) => <li key={b.slug}><Link href={`/brands/${b.slug}`}>{b.name}<span>{b.bps !== null ? `Around ${percent(b.bps)} off` : b.products ? plural(b.products, "item") : ""}</span></Link></li>)}</ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
