import type { Metadata } from "next";
import Link from "next/link";
import { MORE } from "@/components/admin/sections";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "More" };

export default async function More() {
  await requireAdmin();
  return <><h1>More</h1><ul className="rows" role="list">{MORE.map((m) => <li key={m.href}><Link className="row" href={m.href}><strong>{m.label}</strong><span className="muted small">{m.note}</span></Link></li>)}</ul></>;
}
