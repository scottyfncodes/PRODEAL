import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { moneyExact } from "@/lib/money";
import { ACTIVE_STATUSES, STATUS_LABEL } from "@/lib/order-status";
import { orderTotals } from "@/lib/orders";
import { dayShort, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Orders" };

export default async function Orders({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdmin();
  const all = (await searchParams).show === "all";
  const orders = await db.order.findMany({ where: all ? {} : { status: { in: ACTIVE_STATUSES } }, include: { items: true, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <>
      <h1>Orders</h1>
      <nav className="tabline" aria-label="Which orders"><Link href="/admin/orders" aria-current={all ? undefined : "page"}>In progress</Link><Link href="/admin/orders?show=all" aria-current={all ? "page" : undefined}>All</Link></nav>
      {orders.length === 0 ? <p>{all ? "No orders yet." : "Nothing in progress."}</p> : (
        <ul className="rows" role="list">
          {orders.map((o) => {
            const act = ["REQUESTED", "PAYMENT_RECEIVED"].includes(o.status) || (o.status === "AWAITING_PAYMENT" && o.paymentSentAt);
            return (
              <li key={o.id}><Link className="row split-row" href={`/admin/orders/${o.number}`}>
                <span><strong>#{o.number} {o.user.name}</strong><br /><span className="muted small">{dayShort(o.createdAt)}, {plural(o.items.reduce((n, i) => n + i.quantity, 0), "item")}, {moneyExact(orderTotals(o).totalCents)}{o.confirmedTotal === null && " est."}</span></span>
                <span className="status end" data-tone={act ? "act" : o.status === "CANCELED" ? "off" : undefined}>{STATUS_LABEL[o.status]}</span>
              </Link></li>
            );
          })}
        </ul>
      )}
    </>
  );
}
