import type { GearRequest } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { Status } from "@/components/Trail";
import { requireAdmin } from "@/lib/auth";
import { listed } from "@/lib/brands";
import { db } from "@/lib/db";
import { OWNER_NEXT } from "@/lib/gear-status";
import { optionsText } from "@/lib/message";
import { NEEDS_OWNER } from "@/lib/requests";
import { ago, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Requests" };

type Row = GearRequest & { user: { name: string } };

const Line = ({ r }: { r: Row }) => (
  <li><Link className="request-row" href={`/admin/requests/${r.number}`}>
    <strong>{r.brandName} {r.product}</strong>
    {OWNER_NEXT[r.status] ? <span className="go">{OWNER_NEXT[r.status]!.go}</span> : <Status status={r.status} owner />}
    <span className="muted small">{r.user.name.split(" ")[0]}, {optionsText(r).toLowerCase()}</span>
    <span className="muted small">{ago(r.updatedAt)}</span>
  </Link></li>
);

export default async function Requests({ searchParams }: PageProps<"/admin">) {
  await requireAdmin();
  const all = (await searchParams).all === "1";
  const include = { user: { select: { name: true } } };
  const [needs, waiting, past, live, unread, people, contact, logos] = await Promise.all([
    db.gearRequest.findMany({ where: { status: { in: NEEDS_OWNER } }, orderBy: { updatedAt: "asc" }, include }),
    db.gearRequest.findMany({ where: { status: { in: ["QUOTED", "ORDERED", "SHIPPED"] } }, orderBy: { updatedAt: "desc" }, include }),
    db.gearRequest.findMany({ where: { status: { in: ["COMPLETED", "DECLINED"] } }, orderBy: { updatedAt: "desc" }, include, take: all ? 500 : 11 }),
    db.brand.count({ where: listed }),
    db.program.count({ where: { policy: "UNREVIEWED", brands: { some: {} } } }),
    db.user.count({ where: { role: "CUSTOMER", disabledAt: null } }),
    db.setting.count({ where: { key: "ownerPhone", value: { not: "" } } }),
    db.brand.count({ where: { logoUrl: { not: null } } }),
  ]);
  const setup = [
    unread > 0 && { href: "/admin/programs", what: "Say which programs let you buy for family", why: `${plural(unread, "program")} to answer. Their brands stay out of the directory until you do.`, go: "Answer" },
    live === 0 && { href: "/admin/brands", what: "Confirm your brands", why: "Only brands you’ve checked yourself are shown.", go: "Confirm" },
    logos === 0 && { href: "/admin/brands/logos", what: "Find the logos", why: "One tap looks for them all, each on its brand’s own site.", go: "Find" },
    people === 0 && { href: "/admin/people", what: "Invite someone", why: "They get a private link to choose a password.", go: "Invite" },
    contact === 0 && { href: "/admin/settings", what: "Add your phone number", why: "So their texts about a request come straight to you.", go: "Add" },
  ].filter((x) => x !== false);
  return (
    <>
      <h1>Requests</h1>
      {needs.length > 0 && (
        <section className="needs" aria-labelledby="needs-title">
          <h2 id="needs-title">{needs.length === 1 ? "One needs you" : `${needs.length} need you`}</h2>
          <ul role="list">{needs.map((r) => <Line key={r.id} r={r} />)}</ul>
        </section>
      )}
      {needs.length === 0 && <p className="note">{waiting.length || past.length ? "You’re all caught up." : "Nothing has been asked for yet. New requests land right here."}</p>}
      {setup.length > 0 && (
        <section className="block"><h2>Before you share it</h2><ul className="rows todo" role="list">{setup.map((s) => <li key={s.href}><Link className="row" href={s.href}><span><strong>{s.what}</strong><br /><span className="muted small">{s.why}</span></span><span className="go">{s.go}</span></Link></li>)}</ul></section>
      )}
      {waiting.length > 0 && <section className="block"><h2>Under way</h2><ul className="lines" role="list">{waiting.map((r) => <Line key={r.id} r={r} />)}</ul></section>}
      {past.length > 0 && <section className="block"><h2>Done</h2><ul className="lines" role="list">{past.slice(0, all ? 500 : 10).map((r) => <Line key={r.id} r={r} />)}</ul>{!all && past.length > 10 && <Link className="text-btn" href="/admin?all=1">Show them all</Link>}</section>}
    </>
  );
}
