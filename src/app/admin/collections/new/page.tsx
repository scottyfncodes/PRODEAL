import type { Metadata } from "next";
import Link from "next/link";
import { CollectionForm } from "@/components/admin/CollectionForm";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Add a collection" };

export default async function NewCollection() {
  await requireAdmin();
  return <><Link className="crumb" href="/admin/collections">Collections</Link><h1>Add a collection</h1><CollectionForm /></>;
}
