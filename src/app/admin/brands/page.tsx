import type { Metadata } from "next";
import Link from "next/link";
import { BrandList } from "@/components/admin/BrandList";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { dealText } from "@/lib/pricing";
import { day } from "@/lib/text";

export const metadata: Metadata = { title: "Brands" };
const YEAR = 365 * 864e5;

export default async function Brands() {
  await requireAdmin();
  const brands = await db.brand.findMany({ orderBy: { name: "asc" }, include: { program: { select: { name: true, policy: true } } } });
  return (
    <>
      <div className="head"><h1>Brands</h1><Link className="btn small" href="/admin/brands/new">Add a brand</Link></div>
      <p className="muted intro">Check a discount in your own account, type it in, confirm. Until then nobody else sees the brand.</p>
      <p className="links wall-link"><Link href="/admin/brands/logos">Logos<span className="muted small num">{brands.filter((b) => b.logoUrl).length} of {brands.length}</span></Link></p>
      <BrandList brands={brands.map((b) => {
        const policy = b.program?.policy;
        // A program that turns out to be for the owner alone takes its brands back off the page.
        const blocked = policy === "MEMBER_ONLY" ? "Own use only" : policy === "UNREVIEWED" ? "Answer its program first" : "";
        const state = b.hidden ? "hidden" : b.confirmedAt && b.minBps && !blocked ? "live" : "check";
        const stale = state === "live" && Date.now() - b.confirmedAt!.getTime() > YEAR;
        return {
          id: b.id, name: b.name, state, stale, blocked, min: b.minBps ? String(b.minBps / 100) : "", max: b.maxBps ? String(b.maxBps / 100) : "",
          line: state === "live" ? `${dealText(b)} off, ${stale ? "last checked" : "checked"} ${day(b.confirmedAt!)}${b.websiteUrl ? "" : ", no website yet"}` : (b.program?.name ?? "No program"),
        };
      })} />
    </>
  );
}
