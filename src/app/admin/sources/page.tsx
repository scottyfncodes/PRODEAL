import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { percent } from "@/lib/money";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Discount programs" };
const POLICY = { UNREVIEWED: "Rules not read yet, so orders wait", ALLOWED: "Fine to buy for others", GIFTABLE_ONLY: "Giftable items only. The rest is just for you", MEMBER_ONLY: "Only for you, so never offered" };

export default async function Sources() {
  await requireAdmin();
  const sources = await db.discountSource.findMany({ include: { _count: { select: { brandOffers: true } } }, orderBy: { name: "asc" } });
  return (
    <>
      <div className="head"><h1>Discount programs</h1><Link className="btn small" href="/admin/sources/new">Add one</Link></div>
      <p className="muted list-note">Your customer never sees these names, only the price they lead to. What&rsquo;s on file from each is in <Link className="link" href="/admin/connections">Connections</Link>.</p>
      <ul className="rows" role="list">
        {sources.map((s) => (
          <li key={s.id}><Link className="row split-row" href={`/admin/sources/${s.id}`}>
            <span><strong>{s.name}</strong>{!s.active && <span className="muted"> (off)</span>}<br /><span className="muted small">{plural(s._count.brandOffers, "brand")} here{s.reportedBrandCount ? `, of about ${s.reportedBrandCount.toLocaleString("en-US")} it lists` : ""}</span><br /><span className={`small ${s.recipientPolicy === "UNREVIEWED" ? "gone" : "muted"}`}>{POLICY[s.recipientPolicy]}</span></span>
            <span className="end num">{s.defaultBps ? `${percent(s.defaultBps)} off` : <span className="muted small">Varies</span>}</span>
          </Link></li>
        ))}
      </ul>
    </>
  );
}
