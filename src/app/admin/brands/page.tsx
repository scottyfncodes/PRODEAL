import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { BrandList } from "@/components/admin/BrandList";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { collectMissingLogos } from "@/lib/logos";
import { offText } from "@/lib/pricing";
import { day } from "@/lib/text";

export const metadata: Metadata = { title: "Brands" };
export const maxDuration = 300;
const YEAR = 365 * 864e5;

export default async function Brands() {
  await requireAdmin();
  const [brands, programs] = await Promise.all([
    db.brand.findMany({ orderBy: { name: "asc" } }),
    db.program.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, policy: true, rules: true } }),
  ]);
  const policyOf = new Map(programs.map((p) => [p.id, p.policy]));
  // Any logos still missing turn up while the owner gets on with it.
  after(() => collectMissingLogos(200_000).catch((error) => console.error("Logo search failed.", error)));
  return (
    <>
      <div className="head"><h1>Brands</h1><Link className="btn small" href="/admin/brands/new">Add a brand</Link></div>
      <p className="muted intro">Tick the ones you can buy, add the discount if you know it, confirm. Until then nobody else sees them.</p>
      <p className="links wall-link"><Link href="/admin/brands/logos">Logos<span className="muted small num">{brands.filter((b) => b.logoUrl).length} of {brands.length}</span></Link></p>
      <BrandList programs={programs} brands={brands.map((b) => {
        // A program that turns out to be for the owner alone takes its brands back off the page.
        const policy = b.programId ? policyOf.get(b.programId) : "ALLOWED";
        const state = b.hidden ? "hidden" : b.confirmedAt && (policy === "ALLOWED" || policy === "GIFTABLE_ONLY") ? "live" : "check";
        const stale = state === "live" && Date.now() - b.confirmedAt!.getTime() > YEAR;
        return {
          id: b.id, name: b.name, state, stale, programId: b.programId, min: b.minBps ? String(b.minBps / 100) : "", max: b.maxBps ? String(b.maxBps / 100) : "",
          line: state === "live" ? `${offText(b)}, ${stale ? "last checked" : "checked"} ${day(b.confirmedAt!)}${b.websiteUrl ? "" : ", no website yet"}` : b.notes.split("\n")[0].slice(0, 90),
        };
      })} />
    </>
  );
}
