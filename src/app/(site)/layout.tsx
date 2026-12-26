import Link from "next/link";
import type { ReactNode } from "react";
import { Byline } from "@/components/Byline";
import { PriceReady, TabBar, TopNav } from "@/components/Nav";
import { Wordmark } from "@/components/Wordmark";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { pendingCount } from "@/lib/requests";
import { plural } from "@/lib/text";

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const me = await requireUser(), admin = me.role === "ADMIN";
  const [quoted, pending] = await Promise.all([
    db.gearRequest.findMany({ where: { userId: me.id, status: "QUOTED" }, orderBy: { updatedAt: "asc" }, select: { number: true, product: true } }),
    admin ? pendingCount() : 0,
  ]);
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="mark"><Wordmark label="PRODEAL, home" /></Link>
          <TopNav admin={admin} waiting={quoted.length} />
          {admin && <Link className="text-btn small only-phone" href="/admin">Dashboard</Link>}
        </div>
      </header>
      {pending > 0 && <Link className="due act" href="/admin"><span className="wrap"><span>{plural(pending, "gear request")} {pending === 1 ? "needs" : "need"} you</span><span className="link">Open</span></span></Link>}
      <PriceReady quoted={quoted} />
      <main id="main">{children}</main>
      <footer className="foot"><div className="wrap"><Wordmark /><Byline /></div></footer>
      <TabBar waiting={quoted.length} />
    </div>
  );
}
