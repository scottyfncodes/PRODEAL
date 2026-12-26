import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Plate } from "@/components/Photo";
import { requireAdmin } from "@/lib/auth";
import { priceOf, pricingInclude } from "@/lib/catalog";
import { db } from "@/lib/db";
import { money } from "@/lib/money";

export const metadata: Metadata = { title: "Products" };
const TABS = [["", "All"], ["ACTIVE", "In the shop"], ["DRAFT", "Drafts"], ["ARCHIVED", "Put away"]] as const;
const LABEL = { ACTIVE: "", DRAFT: "Draft", ARCHIVED: "Put away" };
const TAKE = 60;

export default async function Products({ searchParams }: PageProps<"/admin/products">) {
  await requireAdmin();
  const params = await searchParams;
  const q = String(params.q ?? "").trim().slice(0, 100), page = Math.min(1000, Math.max(1, Math.trunc(Number(params.page)) || 1));
  const status = TABS.find(([v]) => v === params.show)?.[0] ?? "";
  const words = q.toLowerCase().replace(/['’]/g, "").split(/\s+/).filter(Boolean);
  const where = { ...(status ? { status } : {}), AND: words.map((w) => ({ searchText: { contains: w } })) };
  const [products, total] = await Promise.all([
    db.product.findMany({ where, include: { ...pricingInclude, images: { orderBy: { sort: "asc" }, take: 1 } }, orderBy: { updatedAt: "desc" }, skip: (page - 1) * TAKE, take: TAKE }),
    db.product.count({ where }),
  ]);
  const href = (change: Record<string, string | number>) => `/admin/products?${new URLSearchParams(Object.entries({ q, show: status, ...change }).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)]))}`;
  return (
    <>
      <div className="head"><h1>Products</h1><Link className="btn small" href="/admin/products/new">Add a product</Link></div>
      <form className="searchbar" action="/admin/products"><Icon name="search" size={19} /><label className="sr" htmlFor="q">Search products</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Search products" /></form>
      <nav className="tabline" aria-label="Which products">{TABS.map(([v, l]) => <Link key={v} href={href({ show: v })} aria-current={v === status ? "page" : undefined}>{l}</Link>)}</nav>
      {products.length === 0 ? <p>{q ? `Nothing matches “${q}”.` : "Nothing here yet."}</p> : (
        <ul className="rows" role="list">
          {products.map((p) => {
            const price = priceOf(p);
            return (
              <li key={p.id}><Link className="row pic" href={`/admin/products/${p.id}`}>
                <Plate image={p.images[0] ? { url: p.images[0].url, alt: "" } : null} sizes="52px" />
                <span><strong>{p.name}</strong><br /><span className="muted small">{[p.brand.name, LABEL[p.status], p.availability === "UNAVAILABLE" && "Not available", p.retailIds.length > 0 && "live"].filter(Boolean).join(", ")}</span></span>
                <span className="end num">{price.cents === null ? <span className="muted">No price</span> : money(price.cents)}<br /><span className="muted small">{price.state === "CONFIRMED" ? "Verified" : price.state === "ESTIMATED" ? "Estimate" : `${money(p.msrpCents)} retail`}</span></span>
              </Link></li>
            );
          })}
        </ul>
      )}
      {total > TAKE && <nav className="pager" aria-label="Pages">{page > 1 ? <Link className="btn quiet small" href={href({ page: page - 1 })}>Previous</Link> : <span />}<span className="muted small num">Page {page} of {Math.ceil(total / TAKE)}</span>{page * TAKE < total ? <Link className="btn quiet small" href={href({ page: page + 1 })}>Next</Link> : <span />}</nav>}
    </>
  );
}
