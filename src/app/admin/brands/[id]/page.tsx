import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandForm } from "@/components/admin/BrandForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Brand" };
export const maxDuration = 60;

/** One brand, or a new one at /admin/brands/new. */
export default async function EditBrand({ params, searchParams }: PageProps<"/admin/brands/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const brand = id === "new" ? undefined : await db.brand.findUnique({ where: { id } });
  if (brand === null) notFound();
  return (
    <>
      <Link className="crumb" href="/admin/brands">Brands</Link>
      <h1>{brand?.name ?? "Add a brand"}</h1>
      {(await searchParams).saved === "1" && <p className="notice good added" role="status">Added. <Link className="link" href="/admin/brands/new">Add another</Link></p>}
      <BrandForm brand={brand} key={brand?.id ?? "new"} />
    </>
  );
}
