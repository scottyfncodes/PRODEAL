import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandForm } from "@/components/admin/BrandForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Edit brand" };

export default async function EditBrand({ params, searchParams }: PageProps<"/admin/brands/[id]">) {
  await requireAdmin();
  const brand = await db.brand.findUnique({ where: { id: (await params).id }, include: { offers: true } });
  if (!brand) notFound();
  return <><Link className="crumb" href="/admin/brands">Brands</Link><h1>{brand.name}</h1>{(await searchParams).saved === "1" && <p className="notice good price-now" role="status">Added. <Link className="link" href="/admin/brands/new">Add another</Link></p>}<BrandForm brand={brand} /></>;
}
