"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const under = (path: string, ...roots: string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

const TABS: { href: string; label: string; icon: IconName; on: (p: string) => boolean }[] = [
  { href: "/", label: "Home", icon: "home", on: (p) => p === "/" },
  { href: "/shop", label: "Shop", icon: "shop", on: (p) => under(p, "/shop", "/p", "/brands", "/collections") },
  { href: "/saved", label: "Saved", icon: "heart", on: (p) => under(p, "/saved") },
  { href: "/cart", label: "Cart", icon: "cart", on: (p) => under(p, "/cart", "/checkout") },
  { href: "/orders", label: "Orders", icon: "orders", on: (p) => under(p, "/orders") },
];

export function TabBar({ inCart }: { inCart: number }) {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.on(path) ? "page" : undefined}>
          <Icon name={t.icon} size={23} />
          {t.label}
          {t.href === "/cart" && inCart > 0 && <span className="count"><span className="sr">, </span>{inCart}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function TopNav({ admin }: { admin: boolean }) {
  const path = usePathname();
  const links = [
    { href: "/shop", label: "Shop", on: under(path, "/shop", "/p") },
    { href: "/brands", label: "Brands", on: under(path, "/brands") },
    { href: "/saved", label: "Saved", on: under(path, "/saved") },
    { href: "/orders", label: "Orders", on: under(path, "/orders") },
    ...(admin ? [{ href: "/admin", label: "Dashboard", on: false }] : []),
  ];
  return (
    <nav className="topnav" aria-label="Main">
      {links.map((l) => <Link key={l.href} href={l.href} aria-current={l.on ? "page" : undefined}>{l.label}</Link>)}
    </nav>
  );
}
