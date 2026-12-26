import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SourceForm } from "@/components/admin/SourceForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Discount program" };

export default async function EditSource({ params }: PageProps<"/admin/sources/[id]">) {
  await requireAdmin();
  const source = await db.discountSource.findUnique({ where: { id: (await params).id } });
  if (!source) notFound();
  return <><Link className="crumb" href="/admin/sources">Discount programs</Link><h1>{source.name}</h1><SourceForm source={source} /></>;
}
