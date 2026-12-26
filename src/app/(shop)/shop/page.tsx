import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Grid } from "@/components/ProductCard";
import { Icon } from "@/components/icons";
import { FilterDialog, FilterPanel, SortSelect } from "@/components/ShopFilters";
import { requireUser } from "@/lib/auth";
import { brandDirectory, PRICE_BANDS, readShopQuery, savedIds, shop, type ShopQuery } from "@/lib/catalog";
import { db } from "@/lib/db";
import { freshenQuietly, HOUR } from "@/lib/retail-sync";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Shop" };

/** The query as a link, with some of it changed. Defaults are left out so links stay readable. */
function link(q: ShopQuery, change: Partial<ShopQuery>): string {
  const n = { ...q, page: 1, ...change };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  for (const k of ["category", "brand", "size", "color"] as const) for (const v of n[k]) p.append(k, v);
  if (n.fit) p.set("fit", n.fit);
  if (n.price) p.set("price", n.price);
  if (n.savings) p.set("savings", String(n.savings));
  if (n.confirmed) p.set("confirmed", "1");
  if (n.sort !== "top") p.set("sort", n.sort);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/shop?${s}` : "/shop";
}

export default async function Shop({ searchParams }: PageProps<"/shop">) {
  const me = await requireUser();
  const params = await searchParams;
  const q = readShopQuery(params);
  const [result, saved, categories, brands, matchingBrands] = await Promise.all([
    shop(q),
    savedIds(me.id),
    db.category.findMany({ where: { slug: { in: q.category } } }),
    q.brand.length ? brandDirectory({ slug: { in: q.brand } }) : [],
    q.q.length > 1 ? brandDirectory({ name: { contains: q.q, mode: "insensitive" } }).then((b) => b.slice(0, 6)) : [],
  ]);
  const { facets } = result;
  // What was just looked at is made current for the next look.
  after(() => freshenQuietly({ id: { in: result.cards.map((c) => c.id) } }, 6 * HOUR));

  const without = (k: "category" | "brand" | "size" | "color", v: string) => link(q, { [k]: q[k].filter((x) => x !== v) });
  const chips = [
    ...categories.map((c) => ({ label: c.name, href: without("category", c.slug) })),
    ...brands.map((b) => ({ label: b.name, href: without("brand", b.slug) })),
    ...(q.fit ? [{ label: q.fit === "men" ? "Men’s" : "Women’s", href: link(q, { fit: "" }) }] : []),
    ...q.size.map((s) => ({ label: `Size ${s}`, href: without("size", s) })),
    ...q.color.map((c) => ({ label: c, href: without("color", c) })),
    ...(q.price ? [{ label: PRICE_BANDS.find((b) => b.id === q.price)!.label, href: link(q, { price: "" }) }] : []),
    ...(q.savings ? [{ label: `${q.savings}% off or more`, href: link(q, { savings: 0 }) }] : []),
    ...(q.confirmed ? [{ label: "Verified prices", href: link(q, { confirmed: false }) }] : []),
  ];
  const title = q.q ? `“${q.q}”` : categories.length === 1 ? categories[0].name : brands.length === 1 && !categories.length ? brands[0].name : "Shop";
  const nothingYet = result.total === 0 && !q.q && !chips.length;

  return (
    <div className="wrap page">
      <h1>{title}</h1>
      <form className="searchbar" action="/shop" role="search">
        <Icon name="search" size={19} />
        <label className="sr" htmlFor="q">Search products and brands</label>
        <input id="q" name="q" type="search" defaultValue={q.q} placeholder="Search products and brands" enterKeyHint="search" autoFocus={params.focus === "1"} />
      </form>

      {matchingBrands.length > 0 && (
        <p className="brand-hits">Brands: {matchingBrands.map((b, i) => <span key={b.slug}>{i > 0 && ", "}<Link className="link" href={`/brands/${b.slug}`}>{b.name}</Link></span>)}</p>
      )}

      {nothingYet ? (
        <div className="empty">
          <h2>The shelves are being stocked</h2>
          <p>Nothing is here yet. If you already know what you want, send a link and it can be looked up for you.</p>
          <Link className="btn" href="/request">Request an item</Link>
        </div>
      ) : (
        <div className="shop-layout">
          <aside className="shop-side" aria-label="Filters"><FilterPanel facets={facets} query={q} /></aside>
          <div>
            <div className="shop-tools">
              <FilterDialog facets={facets} query={q} active={chips.length} />
              <p className="muted small num" role="status">{plural(result.total, "item")}</p>
              <SortSelect value={q.sort} />
            </div>
            {chips.length > 0 && (
              <ul className="chips" role="list">
                {chips.map((c) => <li key={c.label}><Link className="chip" href={c.href} aria-label={`Remove ${c.label}`}>{c.label}<Icon name="close" /></Link></li>)}
              </ul>
            )}
            {result.cards.length ? (
              <><h2 className="sr">Products</h2><Grid items={result.cards} saved={saved} className="three" /></>
            ) : (
              <div className="empty">
                <h2>{q.q ? `Nothing here for “${q.q}”` : "Nothing matches all of that"}</h2>
                <p>{q.q ? "It may still be possible to get. Send a link to it and you'll hear back." : "Remove a filter or two to see more."}</p>
                {q.q ? <Link className="btn" href="/request">Request it</Link> : <Link className="btn" href={link({ ...q, category: [], brand: [], size: [], color: [], fit: "", price: "", savings: 0, confirmed: false }, {})}>Clear filters</Link>}
              </div>
            )}
            {result.pages > 1 && (
              <nav className="pager" aria-label="Pages">
                {q.page > 1 ? <Link className="btn quiet small" href={link(q, { page: q.page - 1 })}>Previous</Link> : <span />}
                <span className="muted small num">Page {q.page} of {result.pages}</span>
                {q.page < result.pages ? <Link className="btn quiet small" href={link(q, { page: q.page + 1 })}>Next</Link> : <span />}
              </nav>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
