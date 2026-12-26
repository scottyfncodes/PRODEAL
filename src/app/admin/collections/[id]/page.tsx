import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CollectionForm } from "@/components/admin/CollectionForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Edit collection" };

export default async function EditCollection({ params }: PageProps<"/admin/collections/[id]">) {
  await requireAdmin();
  const collection = await db.collection.findUnique({ where: { id: (await params).id }, include: { products: { orderBy: { sort: "asc" }, include: { product: { select: { id: true, name: true, brand: { select: { name: true } } } } } } } });
  if (!collection) notFound();
  return <><Link className="crumb" href="/admin/collections">Collections</Link><h1>{collection.title}</h1><CollectionForm collection={collection} /></>;
}
