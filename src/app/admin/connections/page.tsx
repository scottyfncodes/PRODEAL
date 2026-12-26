import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { connections } from "@/lib/connection-status";
import { day, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Connections" };

const OFFERS = { item: "Giftable items can be bought for others", event: "Friends and family events only", none: "Just for you" };

export default async function Connections() {
  await requireAdmin();
  const all = await connections();
  return (
    <>
      <h1>Connections</h1>
      <p className="muted list-note">None of these programs offers members a live link, so nothing here updates by itself. You bring things in, and PRODEAL keeps track of what to check again.</p>
      <ul className="rows" role="list">
        {all.map(({ provider: p, source: s, brands, items, due }) => (
          <li key={p.slug}><Link className="row split-row" href={`/admin/connections/${p.slug}`}>
            <span>
              <strong>{s?.name ?? p.name}</strong>{s && !s.active && <span className="muted"> (off)</span>}<br />
              <span className="muted small">{!s ? OFFERS[p.gift ?? "none"] : `${plural(brands, "brand")}, ${plural(items, "item")}. ${s.refreshedAt ? `Updated ${day(s.refreshedAt)}` : "Nothing brought in yet"}`}</span>
              {due > 0 && <><br /><span className="small gone">{due} to check again</span></>}
            </span>
            <span className="end muted small">{s ? "By hand" : "Set up"}</span>
          </Link></li>
        ))}
      </ul>
    </>
  );
}
