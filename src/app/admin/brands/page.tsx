import type { Metadata } from "next";
import Link from "next/link";
import { BrandList } from "@/components/admin/BrandList";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { offText } from "@/lib/pricing";
import { day } from "@/lib/text";

export const metadata: Metadata = { title: "Brands" };
const YEAR = 365 * 864e5;

export default async function Brands() {
  await requireAdmin();
  const [brands, programs] = await Promise.all([
    db.brand.findMany({ orderBy: { name: "asc" }, include: { program: { select: { name: true } } } }),
    db.program.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <>
      <div className="head"><h1>Brands</h1><Link className="btn small" href="/admin/brands/new">Add a brand</Link></div>
      {brands.some((b) => !b.confirmedAt && !b.hidden) && <p className="muted intro">Tick the ones you can buy, add the discount if you know it, confirm. Until then nobody else sees them.</p>}
      <BrandList programs={programs} brands={brands.map((b) => {
        const state = b.hidden ? "hidden" : b.confirmedAt ? "live" : "check";
        const stale = state === "live" && Date.now() - b.confirmedAt!.getTime() > YEAR;
        return {
          id: b.id, name: b.name, state, stale, programId: b.programId, min: b.minBps ? String(b.minBps / 100) : "", max: b.maxBps ? String(b.maxBps / 100) : "",
          line: state === "live" ? `${offText(b)}${b.program ? ` on ${b.program.name}` : ""}, ${stale ? "last checked" : "checked"} ${day(b.confirmedAt!)}${b.websiteUrl ? "" : ", no website yet"}` : b.notes.split("\n")[0].slice(0, 90),
        };
      })} />
    </>
  );
}
