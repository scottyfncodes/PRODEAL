import type { Metadata } from "next";
import Link from "next/link";
import { SourceForm } from "@/components/admin/SourceForm";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Add a program" };

export default async function NewSource() {
  await requireAdmin();
  return <><Link className="crumb" href="/admin/sources">Discount programs</Link><h1>Add a program</h1><SourceForm /></>;
}
