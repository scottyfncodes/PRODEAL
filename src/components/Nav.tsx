"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const under = (path: string, ...roots: string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

const TABS: { href: string; label: string; icon: IconName; on: (p: string) => boolean }[] = [
  { href: "/", label: "Brands", icon: "tag", on: (p) => p === "/" || under(p, "/brands") },
  { href: "/request", label: "Request", icon: "pack", on: (p) => p === "/request" },
  { href: "/requests", label: "Your gear", icon: "parcel", on: (p) => under(p, "/requests") },
  { href: "/account", label: "Account", icon: "person", on: (p) => under(p, "/account") },
];

/** `waiting` is how many of their requests need an answer from them. */
export function TabBar({ waiting }: { waiting: number }) {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.on(path) ? "page" : undefined}>
          <Icon name={t.icon} size={23} />
          {t.label}
          {t.href === "/requests" && waiting > 0 && <span className="count"><span className="sr">, </span>{waiting}<span className="sr"> to answer</span></span>}
        </Link>
      ))}
    </nav>
  );
}

/** "Your price is ready", on every page but the one it leads to. */
export function PriceReady({ quoted }: { quoted: { number: number; product: string }[] }) {
  const path = usePathname(), one = quoted.length === 1, href = one ? `/requests/${quoted[0].number}` : "/requests";
  if (!quoted.length || path === href) return null;
  return <Link className="due" href={href}><span className="wrap"><span className="clip">{one ? `Your price is ready: ${quoted[0].product}` : `${quoted.length} prices are ready`}</span><span className="link">See {one ? "it" : "them"}</span></span></Link>;
}

export function TopNav({ waiting, admin }: { waiting: number; admin: boolean }) {
  const path = usePathname();
  return (
    <nav className="topnav" aria-label="Main">
      {TABS.map((t) => <Link key={t.href} href={t.href} aria-current={t.on(path) ? "page" : undefined}>{t.label}{t.href === "/requests" && waiting > 0 && <span className="count"><span className="sr">, </span>{waiting}<span className="sr"> to answer</span></span>}</Link>)}
      {admin && <Link href="/admin">Dashboard</Link>}
    </nav>
  );
}
