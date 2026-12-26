import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Brands" };
const TAKE = 100;

export default async function Brands({ searchParams }: PageProps<"/admin/brands">) {
  await requireAdmin();
  const params = await searchParams;
  const q = String(params.q ?? "").trim().slice(0, 80), page = Math.min(1000, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const where = q ? { name: { contains: q, mode: "insensitive" as const } } : {};
  const [brands, total] = await Promise.all([
    db.brand.findMany({ where, include: { offers: { where: { active: true }, include: { source: { select: { name: true } } } }, _count: { select: { products: true } } }, orderBy: { name: "asc" }, skip: (page - 1) * TAKE, take: TAKE }),
    db.brand.count({ where }),
  ]);
  const href = (p: number) => `/admin/brands?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <>
      <div className="head"><h1>Brands</h1><Link className="btn small" href="/admin/brands/new">Add a brand</Link></div>
      <form className="searchbar" action="/admin/brands"><Icon name="search" size={19} /><label className="sr" htmlFor="q">Search brands</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Search brands" /></form>
      <p className="muted small list-note">{plural(total, "brand")}. Have a list? <Link className="link" href="/admin/import">Import it</Link>.</p>
      <ul className="rows" role="list">
        {brands.map((b) => (
          <li key={b.id}><Link className="row split-row" href={`/admin/brands/${b.id}`}>
            <span><strong>{b.name}</strong>{b.hidden && <span className="muted"> (hidden)</span>}<br /><span className="muted small">{b.offers.map((o) => o.source.name).join(", ") || "No program yet"}</span></span>
            <span className="end muted small">{b._count.products > 0 && plural(b._count.products, "product")}</span>
          </Link></li>
        ))}
      </ul>
      {total > TAKE && <nav className="pager" aria-label="Pages">{page > 1 ? <Link className="btn quiet small" href={href(page - 1)}>Previous</Link> : <span />}<span className="muted small num">Page {page} of {Math.ceil(total / TAKE)}</span>{page * TAKE < total ? <Link className="btn quiet small" href={href(page + 1)}>Next</Link> : <span />}</nav>}
    </>
  );
}
