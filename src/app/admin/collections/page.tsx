import type { Metadata } from "next";
import Link from "next/link";
import { Plate } from "@/components/Photo";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Collections" };

export default async function Collections() {
  await requireAdmin();
  const rows = await db.collection.findMany({ include: { _count: { select: { products: true } } }, orderBy: [{ sort: "asc" }, { title: "asc" }] });
  return (
    <>
      <div className="head"><h1>Collections</h1><Link className="btn small" href="/admin/collections/new">Add one</Link></div>
      <p className="muted list-note">The one in season leads the home page. Empty ones stay hidden.</p>
      <ul className="rows" role="list">{rows.map((c) => <li key={c.id}><Link className="row pic" href={`/admin/collections/${c.id}`}><Plate image={c.imageUrl ? { url: c.imageUrl, alt: "" } : null} sizes="52px" /><span><strong>{c.title}</strong><br /><span className="muted small">{plural(c._count.products, "product")}</span></span><span className="muted small">{c.published ? "" : "Hidden"}</span></Link></li>)}</ul>
    </>
  );
}
