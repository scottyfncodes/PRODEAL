import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cancelOrder, sentPayment } from "@/app/actions/shop";
import { CopyButton } from "@/components/CopyButton";
import { ActionForm } from "@/components/forms";
import { Plate } from "@/components/Photo";
import { Sums } from "@/components/Sums";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { moneyExact } from "@/lib/money";
import { ORDER_FLOW, STATUS_LABEL, STATUS_NOTE } from "@/lib/order-status";
import { orderInclude, orderTotals, unitCents } from "@/lib/orders";
import { payLink } from "@/lib/pay-links";
import { payMethods } from "@/lib/settings";
import { day, dayShort } from "@/lib/text";

export async function generateMetadata({ params }: PageProps<"/orders/[number]">): Promise<Metadata> {
  return { title: `Order #${(await params).number}` };
}

export default async function Order({ params, searchParams }: PageProps<"/orders/[number]">) {
  const me = await requireUser();
  const number = Number((await params).number);
  if (!Number.isSafeInteger(number) || number < 1 || number > 2_147_483_647) notFound();
  const order = await db.order.findFirst({ where: { number, userId: me.id }, include: orderInclude });
  if (!order) notFound();
  const isNew = (await searchParams).new === "1" && order.status === "REQUESTED";
  const t = orderTotals(order);
  const methods = (await payMethods()).filter((m) => m.enabled);
  const paid = order.payments.reduce((n, p) => n + p.cents, 0);
  const due = (order.confirmedTotal ?? 0) - paid;
  const at = ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number]);
  const when = (s: string) => order.events.findLast((e) => e.status === s)?.createdAt;
  const news = order.events.filter((e) => !e.internal && e.text);

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{isNew ? "Your request is in" : `Order #${order.number}`}</h1>
        <p>{isNew ? "Prices and stock get checked next. You'll have a final total to look over before you pay anything." : order.status === "AWAITING_PAYMENT" && order.paymentSentAt ? `You sent payment by ${order.paymentSentVia}. It's being checked.` : STATUS_NOTE[order.status]}</p>
        {isNew && <p className="muted">Order #{order.number}.{emailConfigured() && ` A copy is on its way to ${me.email}.`}</p>}
      </div>

      <div className="split">
        <div>
          {order.message && <blockquote className="note"><p className="prose">{order.message}</p></blockquote>}

          {order.status === "AWAITING_PAYMENT" && (
            <section className="block">
              <h2>{due < t.totalCents ? `${moneyExact(due)} left to pay` : `Pay ${moneyExact(due)}`}</h2>
              {methods.length === 0 ? <p>Payment details are coming to you directly.</p> : (
                <>
                  <p>Pay directly with whichever you use. Add <strong>PRODEAL #{order.number}</strong> as the note.</p>
                  <ul className="pay" role="list">
                    {methods.map((m) => {
                      const url = payLink(m.id, m.handle, due, order.number);
                      return (
                        <li key={m.id}>
                          <div><strong>{m.label}</strong><p className="handle">{m.handle}</p>{m.instructions && <p className="muted small prose">{m.instructions}</p>}</div>
                          {url ? <a className="btn small" href={url} target="_blank" rel="noopener noreferrer">Open {m.label}</a> : <CopyButton text={m.handle} label={`Copy ${m.label} address`} />}
                        </li>
                      );
                    })}
                  </ul>
                  {!order.paymentSentAt && (
                    <ActionForm action={sentPayment.bind(null, order.number)} submit="I've sent it" className="form sent" buttonClass="btn quiet">
                      <label className="field"><span>Paid already? Say how</span><select name="method" defaultValue={methods.length === 1 ? methods[0].label : ""} required><option value="" disabled>Choose</option>{methods.map((m) => <option key={m.id}>{m.label}</option>)}</select></label>
                    </ActionForm>
                  )}
                </>
              )}
            </section>
          )}

          {order.shipments.length > 0 && (
            <section className="block">
              <h2>Tracking</h2>
              <ul className="pay" role="list">
                {order.shipments.map((s) => (
                  <li key={s.id}>
                    <div><strong>{s.carrier || "Shipment"}</strong>{s.trackingNumber && <p className="handle num">{s.trackingNumber}</p>}</div>
                    {s.url ? <a className="btn quiet small" href={s.url} target="_blank" rel="noopener noreferrer">Track it</a> : s.trackingNumber && <CopyButton text={s.trackingNumber} label="Copy tracking number" />}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ul className="lines tight" role="list">
            {order.items.map((i) => {
              const cents = unitCents(i);
              return (
                <li className={`line ${i.removed ? "removed" : ""}`} key={i.id}>
                  <Plate image={i.imageUrl ? { url: i.imageUrl, alt: "" } : null} sizes="80px" />
                  <div className="line-copy">
                    <p className="title">{i.name}</p>
                    <p className="muted">{[i.brandName, i.color, i.size && `Size ${i.size}`, `Qty ${i.quantity}`].filter(Boolean).join(", ")}</p>
                    <p className="num">
                      {i.removed ? "Couldn't be supplied, so it's not in your total" : cents === null ? "To be priced" : <>{moneyExact(cents * i.quantity)}{i.finalCents === null && i.quotedState === "ESTIMATED" && " est."} {i.msrpCents > cents && <s className="muted">{moneyExact(i.msrpCents * i.quantity)}</s>}</>}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="order-sums"><Sums totals={t} shippingCents={order.shippingCents} taxCents={order.taxCents} totalCents={t.totalCents} final={order.confirmedTotal !== null}>{paid > 0 && <div><dt>Paid</dt><dd>{moneyExact(paid)}</dd></div>}</Sums></div>
          {order.note && <p className="block prose"><span className="muted">Your note: </span>{order.note}</p>}
        </div>

        <aside className="panel">
          {order.status !== "CANCELED" && (
            <ol className="trail" aria-label="Progress">
              {ORDER_FLOW.map((s, i) => {
                const date = i <= at ? when(s) : undefined;
                return <li key={s} data-done={i <= at || undefined} data-now={i === at || undefined} aria-current={i === at ? "step" : undefined}><span>{STATUS_LABEL[s]}</span>{date && <time dateTime={date.toISOString()}>{dayShort(date)}</time>}</li>;
              })}
            </ol>
          )}
          {news.length > 0 && <ul role="list" className="news small">{news.map((e) => <li key={e.id}><span className="muted">{day(e.createdAt)}</span><br />{e.text}</li>)}</ul>}
          {order.status === "REQUESTED" && (
            <ActionForm action={cancelOrder.bind(null, order.number)} submit="Cancel this request" busy="Canceling" confirm="Cancel this order request?" buttonClass="text-btn link" />
          )}
        </aside>
      </div>
    </div>
  );
}
