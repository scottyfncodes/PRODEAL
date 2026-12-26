import type { Metadata } from "next";
import Link from "next/link";
import { LogoWall } from "@/components/admin/LogoWall";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Logos" };
export const maxDuration = 60;

export default async function Logos() {
  await requireAdmin();
  const brands = await db.brand.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, logoUrl: true, websiteUrl: true } });
  return (
    <>
      <Link className="crumb" href="/admin/brands">Brands</Link>
      <h1>Logos</h1>
      <p className="muted intro">They arrive on their own, each from its brand’s home page. If one looks wrong, use the name instead.</p>
      <LogoWall brands={brands.map((b) => ({ id: b.id, name: b.name, url: b.logoUrl, site: Boolean(b.websiteUrl) }))} />
    </>
  );
}
