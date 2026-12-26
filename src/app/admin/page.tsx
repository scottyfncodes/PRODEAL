import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";
import { dueByProgram } from "@/lib/connection-status";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { money, moneyExact } from "@/lib/money";
import { PAID_STATUSES } from "@/lib/order-status";
import { ledger } from "@/lib/orders";
import { payMethods } from "@/lib/settings";
import { plural } from "@/lib/text";

export default async function Today() {
  const me = await requireAdmin();
  const [open, requests, unsent, methods, unreviewed, real, customers, samples, paid, due] = await Promise.all([
    db.order.findMany({ where: { status: { in: ["REQUESTED", "CONFIRMED", "AWAITING_PAYMENT", "PAYMENT_RECEIVED", "ORDERED"] } }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.itemRequest.findMany({ where: { status: "OPEN" }, include: { user: { select: { name: true } } }, orderBy: { createdAt: "asc" }, take: 10 }),
    db.emailMessage.count({ where: { status: { not: "SENT" } } }),
    payMethods(),
    db.discountSource.findMany({ where: { recipientPolicy: "UNREVIEWED", active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.product.count({ where: { isSample: false } }),
    db.user.count({ where: { role: "CUSTOMER", disabledAt: null } }),
    db.product.count({ where: { isSample: true } }),
    db.order.findMany({ where: { status: { in: PAID_STATUSES } }, include: { items: true } }),
    dueByProgram(),
  ]);

  const todo: { key: string; href: string; what: ReactNode; go: string }[] = [];
  for (const o of open) {
    const href = `/admin/orders/${o.number}`, order = <strong>Order #{o.number} from {o.user.name}</strong>;
    if (o.status === "REQUESTED") todo.push({ key: o.id, href, what: <>{order}<br /><span className="muted small">Check prices and stock</span></>, go: "Confirm" });
    if (o.status === "CONFIRMED") todo.push({ key: o.id, href, what: <>{order}<br /><span className="muted small">Confirmed, but payment hasn&rsquo;t been asked for</span></>, go: "Ask" });
    if (o.status === "AWAITING_PAYMENT" && o.paymentSentAt) todo.push({ key: o.id, href, what: <>{order}<br /><span className="muted small">Says {moneyExact(o.confirmedTotal ?? 0)} was sent by {o.paymentSentVia}</span></>, go: "Check" });
    if (o.status === "PAYMENT_RECEIVED") todo.push({ key: o.id, href, what: <>{order}<br /><span className="muted small">Paid. Place it with the brand</span></>, go: "Order" });
    if (o.status === "ORDERED") todo.push({ key: o.id, href, what: <>{order}<br /><span className="muted small">Waiting on tracking</span></>, go: "Add it" });
  }
  for (const r of requests) todo.push({ key: r.id, href: `/admin/requests#${r.id}`, what: <><strong>{r.title || "An item"}</strong><br /><span className="muted small">{r.user.name} asked if you can get this</span></>, go: "Answer" });
  for (const d of due) todo.push({ key: d.id, href: `/admin/connections/${d.slug}`, what: <><strong>{plural(d.items, "item")} to check at {d.name}</strong><br /><span className="muted small">Prices and giftable marks there may have changed</span></>, go: "Check" });
  if (unsent) todo.push({ key: "mail", href: "/admin/settings#email", what: <><strong>{plural(unsent, "email")} not sent</strong><br /><span className="muted small">{emailConfigured() ? "Something went wrong on the way out" : "Email isn't connected yet"}</span></>, go: "See why" });

  const setup = [
    ...unreviewed.map((s) => ({ key: s.id, href: `/admin/sources/${s.id}`, what: `Read ${s.name}'s rules on buying for someone else`, note: "Until you do, orders that use it can't go ahead" })),
    ...(methods.some((m) => m.enabled) ? [] : [{ key: "pay", href: "/admin/settings#payments", what: "Add how you'd like to be paid", note: "Venmo, Zelle, Cash App or PayPal" }]),
    ...(real ? [] : [{ key: "real", href: "/admin/products/new", what: "Add your first real product", note: samples ? "Only samples are in the shop now" : "The shop is empty" }]),
    ...(customers ? [] : [{ key: "who", href: "/admin/people", what: "Invite your customer", note: "They get a private link to choose a password" }]),
  ];
  const sum = ledger(paid);

  return (
    <>
      <h1>Hello, {me.name.split(" ")[0]}</h1>
      <section className="block" aria-labelledby="todo">
        <h2 id="todo" className="sr">Needs you</h2>
        {todo.length ? <ul className="rows todo" role="list">{todo.map((t) => <li key={t.key}><Link className="row" href={t.href}><span>{t.what}</span><span className="go">{t.go}</span></Link></li>)}</ul> : <p>Nothing needs you right now.</p>}
      </section>
      {setup.length > 0 && (
        <section className="block"><h2>Before you share it</h2>
          <ul className="rows" role="list">{setup.map((t) => <li key={t.key}><Link className="row" href={t.href}><strong>{t.what}</strong><span className="muted small">{t.note}</span></Link></li>)}</ul>
        </section>
      )}
      <section className="block"><h2>So far</h2>
        {sum.orders === 0 ? <p className="muted">Totals appear here after the first paid order.</p> : (
          <>
            <dl className="money">
              <div><dt>Saved off retail</dt><dd>{money(sum.savedCents)}</dd></div>
              <div><dt>Retail value</dt><dd>{money(sum.retailCents)}</dd></div>
              <div><dt>Charged for gear</dt><dd>{money(sum.chargedCents)}</dd></div>
              <div><dt>Your cost</dt><dd>{money(sum.costCents)}</dd></div>
            </dl>
            <p className="muted small">From {plural(sum.orders, "paid order")}, before shipping and tax.{sum.missingCosts > 0 && ` ${plural(sum.missingCosts, "item")} still ${sum.missingCosts === 1 ? "needs" : "need"} a cost.`}</p>
          </>
        )}
      </section>
    </>
  );
}
