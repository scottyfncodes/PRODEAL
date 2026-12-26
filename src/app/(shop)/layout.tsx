import Link from "next/link";
import type { ReactNode } from "react";
import { Byline } from "@/components/Byline";
import { Icon } from "@/components/icons";
import { TabBar, TopNav } from "@/components/Nav";
import { Wordmark } from "@/components/Wordmark";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const me = await requireUser();
  const { _sum } = await db.cartItem.aggregate({ where: { userId: me.id }, _sum: { quantity: true } });
  const inCart = _sum.quantity ?? 0;
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="mark"><Wordmark label="PRODEAL, home" /></Link>
          <TopNav admin={me.role === "ADMIN"} />
          <div className="topbar-icons">
            <Link href="/shop?focus=1" className="icon-btn" aria-label="Search"><Icon name="search" /></Link>
            <Link href="/account" className="icon-btn" aria-label="Your account"><Icon name="person" /></Link>
            <Link href="/cart" className="icon-btn only-wide" aria-label={inCart ? `Cart, ${inCart} in it` : "Cart, empty"}><Icon name="cart" />{inCart > 0 && <span className="count">{inCart}</span>}</Link>
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="foot">
        <div className="wrap">
          <Wordmark />
          <nav aria-label="More">
            <Link href="/brands">Brands</Link>
            <Link href="/request">Request an item</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/account">Account</Link>
          </nav>
          <Byline />
        </div>
      </footer>
      <TabBar inCart={inCart} />
    </div>
  );
}
