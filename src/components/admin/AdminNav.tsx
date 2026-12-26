"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "../icons";

const SECTIONS: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin", label: "Requests", icon: "parcel" },
  { href: "/admin/brands", label: "Brands", icon: "tag" },
  { href: "/admin/programs", label: "Programs", icon: "rules" },
  { href: "/admin/people", label: "People", icon: "person" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

export function AdminNav({ pending }: { pending: number }) {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === href || path.startsWith("/admin/requests") : path.startsWith(href));
  const badge = (href: string) => href === "/admin" && pending > 0 && <span className="count"><span className="sr">, </span>{pending}<span className="sr"> need you</span></span>;
  return (
    <>
      <nav className="tabs five" aria-label="Dashboard">{SECTIONS.map((s) => <Link key={s.href} href={s.href} aria-current={on(s.href) ? "page" : undefined}><Icon name={s.icon} size={23} />{s.label}{badge(s.href)}</Link>)}</nav>
      <nav className="side" aria-label="Dashboard sections">{SECTIONS.map((s) => <Link key={s.href} href={s.href} aria-current={on(s.href) ? "page" : undefined}>{s.label}{badge(s.href)}</Link>)}</nav>
    </>
  );
}
