import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { Byline } from "@/components/Byline";
import { Wordmark } from "@/components/Wordmark";
import { requireAdmin } from "@/lib/auth";
import { pendingCount } from "@/lib/requests";
import "./admin.css";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s | PRODEAL dashboard" } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  const pending = await pendingCount();
  return (
    <div className="shell admin">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="wrap">
          <Link href="/admin" className="mark"><Wordmark label="PRODEAL dashboard" /></Link>
          <Link href="/" className="text-btn small">See the directory</Link>
        </div>
      </header>
      <div className="wrap admin-frame">
        <AdminNav pending={pending} />
        <main id="main" className="admin-main">{children}<Byline /></main>
      </div>
    </div>
  );
}
