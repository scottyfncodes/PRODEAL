"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "../icons";
import { MORE } from "./sections";

export function AdminNav({ orders, requests }: { orders: number; requests: number }) {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === href : path.startsWith(href));
  const inMore = path === "/admin/more" || MORE.some((m) => m.href !== "/admin/requests" && on(m.href));
  const counts: Record<string, number> = { "/admin/orders": orders, "/admin/requests": requests };
  const badge = (href: string) => counts[href] > 0 && <span className="count"><span className="sr">, </span>{counts[href]}</span>;
  const tabs: { href: string; label: string; icon: IconName }[] = [
    { href: "/admin", label: "Today", icon: "home" },
    { href: "/admin/orders", label: "Orders", icon: "orders" },
    { href: "/admin/products", label: "Products", icon: "shop" },
    { href: "/admin/requests", label: "Requests", icon: "search" },
    { href: "/admin/more", label: "More", icon: "filter" },
  ];
  return (
    <>
      <nav className="tabs" aria-label="Dashboard">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={(t.href === "/admin/more" ? inMore : on(t.href)) ? "page" : undefined}><Icon name={t.icon} size={23} />{t.label}{badge(t.href)}</Link>
        ))}
      </nav>
      <nav className="side" aria-label="Dashboard sections">
        {[tabs[0], tabs[1], tabs[2], ...MORE].map((s) => <Link key={s.href} href={s.href} aria-current={on(s.href) ? "page" : undefined}>{s.label}{badge(s.href)}</Link>)}
      </nav>
    </>
  );
}
