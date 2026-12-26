import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { editInclude, ProductForm } from "@/components/admin/ProductForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProduct({ params, searchParams }: PageProps<"/admin/products/[id]">) {
  await requireAdmin();
  const product = await db.product.findUnique({ where: { id: (await params).id }, include: editInclude });
  if (!product) notFound();
  return (
    <>
      <Link className="crumb" href="/admin/products">Products</Link>
      <h1>{product.name}</h1>
      {(await searchParams).saved === "1" && <p className="notice good price-now" role="status">Added{product.status === "ACTIVE" ? ", and in the shop" : ""}. <Link className="link" href="/admin/products/new">Add another</Link></p>}
      <ProductForm product={product} />
    </>
  );
}
