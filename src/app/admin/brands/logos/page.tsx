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
      <p className="muted intro">Each one comes from the brand’s own home page. Look them over: any that’s wrong can go back to the name.</p>
      <LogoWall brands={brands.map((b) => ({ id: b.id, name: b.name, url: b.logoUrl, site: Boolean(b.websiteUrl) }))} />
    </>
  );
}
