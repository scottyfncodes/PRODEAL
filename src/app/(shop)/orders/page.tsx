import type { Metadata } from "next";
import Link from "next/link";
import { Plate } from "@/components/Photo";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { moneyExact } from "@/lib/money";
import { STATUS_LABEL } from "@/lib/order-status";
import { orderTotals } from "@/lib/orders";
import { day, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Orders" };

export default async function Orders() {
  const me = await requireUser();
  const [orders, requests] = await Promise.all([
    db.order.findMany({ where: { userId: me.id }, include: { items: { orderBy: { sort: "asc" } } }, orderBy: { createdAt: "desc" } }),
    db.itemRequest.count({ where: { userId: me.id } }),
  ]);
  return (
    <div className="wrap page narrow">
      <h1>Orders</h1>
      {orders.length === 0 ? (
        <div className="empty"><h2>No orders yet</h2><p>When you send one, you can follow it here from request to doorstep.</p><Link className="btn" href="/shop">Browse the shop</Link></div>
      ) : (
        <ul role="list" className="lines">
          {orders.map((o) => {
            const t = orderTotals(o);
            return (
              <li key={o.id}>
                <Link className="order-row" href={`/orders/${o.number}`}>
                  <span className="title">Order #{o.number}</span>
                  <span className="status" data-tone={o.status === "AWAITING_PAYMENT" && !o.paymentSentAt ? "act" : o.status === "CANCELED" ? "off" : undefined}>{STATUS_LABEL[o.status]}</span>
                  <span className="muted small">{day(o.createdAt)}, {plural(o.items.filter((i) => !i.removed).reduce((n, i) => n + i.quantity, 0), "item")}</span>
                  <span className="num small">{moneyExact(t.totalCents)}{o.confirmedTotal === null && " est."}</span>
                  <span className="thumbs">{o.items.slice(0, 5).map((i) => <Plate key={i.id} image={i.imageUrl ? { url: i.imageUrl, alt: "" } : null} sizes="54px" />)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {requests > 0 && <p className="after-grid"><Link className="link" href="/request">See the items you&rsquo;ve asked about</Link></p>}
    </div>
  );
}
