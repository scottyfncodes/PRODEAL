import type { Metadata } from "next";
import Link from "next/link";
import { BrandForm } from "@/components/admin/BrandForm";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Add a brand" };

export default async function NewBrand() {
  await requireAdmin();
  return <><Link className="crumb" href="/admin/brands">Brands</Link><h1>Add a brand</h1><BrandForm /></>;
}
