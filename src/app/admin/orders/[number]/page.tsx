import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addNote, confirmOrderAction, deletePayment, recordPaymentAction, saveCosts, setStatusAction } from "@/app/actions/admin";
import { BuyWith } from "@/components/admin/BuyWith";
import { OrderEditor } from "@/components/admin/OrderEditor";
import { ActionForm, Submit } from "@/components/forms";
import { Plate } from "@/components/Photo";
import { Sums } from "@/components/Sums";
import { requireAdmin } from "@/lib/auth";
import { providerFor } from "@/lib/connections";
import { db } from "@/lib/db";
import { moneyExact, moneyInput } from "@/lib/money";
import { ORDER_FLOW, STATUS_LABEL } from "@/lib/order-status";
import { giftableNow, ledger, orderInclude, orderTotals } from "@/lib/orders";
import { PAY_LABELS } from "@/lib/settings";
import { day, dayShort, hostOf } from "@/lib/text";

export async function generateMetadata({ params }: PageProps<"/admin/orders/[number]">): Promise<Metadata> {
  return { title: `Order #${(await params).number}` };
}

const Notify = () => <label className="check"><input type="checkbox" name="notify" defaultChecked />Email the customer</label>;

export default async function Order({ params }: PageProps<"/admin/orders/[number]">) {
  await requireAdmin();
  const number = Number((await params).number);
  if (!Number.isSafeInteger(number) || number < 1 || number > 2_147_483_647) notFound();
  const o = await db.order.findUnique({ where: { number }, include: orderInclude });
  if (!o) notFound();
  const programs = await db.discountSource.findMany({ select: { id: true, slug: true, name: true, recipientPolicy: true, restrictions: true }, orderBy: { name: "asc" } });
  const used = new Set(o.items.flatMap((i) => (i.removed ? [] : i.buyWith ?? [])));
  const giftable = await giftableNow(db, o.items);
  // A program that allows giftable items only is in the way when one of its items isn't giftable today.
  const limited = programs.filter((p) => used.has(p.id) && p.recipientPolicy !== "ALLOWED" && (p.recipientPolicy !== "GIFTABLE_ONLY" || o.items.some((i) => !i.removed && i.buyWith === p.id && !giftable.has(i.id))));
  const t = orderTotals(o), paid = o.payments.reduce((n, p) => n + p.cents, 0), due = Math.max(0, (o.confirmedTotal ?? 0) - paid);
  const editable = ["REQUESTED", "CONFIRMED", "AWAITING_PAYMENT"].includes(o.status);
  const settled = !editable && o.status !== "CANCELED";
  const l = ledger([{ items: o.items.map((i) => ({ ...i, isSample: false })) }]);
  const status = setStatusAction.bind(null, number);

  const rules = limited.length > 0 && (
    <div className="notice">
      <p><strong>You can&rsquo;t buy this yet</strong></p>
      {limited.map((p) => <p key={p.id}>{p.recipientPolicy === "MEMBER_ONLY" ? <><Link className="link" href={`/admin/sources/${p.id}`}>{p.name}</Link> is only for your own use. Choose another way to buy these items.</> : p.recipientPolicy === "GIFTABLE_ONLY" ? <>{p.name} only allows this for items it marks as giftable. Check {o.items.filter((i) => !i.removed && i.buyWith === p.id && !giftable.has(i.id)).map((i) => i.name).join(", ")} in <Link className="link" href={providerFor(p.slug) ? `/admin/connections/${p.slug}` : `/admin/sources/${p.id}`}>{providerFor(p.slug) ? "Connections" : "Programs"}</Link>, or choose another way to buy.</> : <>Read <Link className="link" href={`/admin/sources/${p.id}`}>{p.name}</Link>&rsquo;s rules on buying for someone else, then say what they allow.</>}{p.restrictions && <><br /><span className="muted small">{p.restrictions}</span></>}</p>)}
    </div>
  );
  // A program that's cleared can still have a condition, and this is where the buying happens.
  const conditions = programs.filter((p) => used.has(p.id) && p.restrictions && !limited.includes(p)).map((p) => <p className="muted small" key={p.id}>{p.name}: {p.restrictions}</p>);

  const payment = o.confirmedTotal !== null && o.status !== "CANCELED" && (
    <section className="block" key="payment">
      <h2>Payment</h2>
      {o.paymentSentAt && o.status === "AWAITING_PAYMENT" && <p className="notice">{o.user.name} says they sent it by {o.paymentSentVia} on {dayShort(o.paymentSentAt)}. Record it once it arrives.</p>}
      {o.payments.length > 0 && (
        <ul className="rows" role="list">{o.payments.map((p) => <li className="row split-row" key={p.id}><span><strong>{moneyExact(p.cents)}</strong> by {p.method}<br /><span className="muted small">{day(p.receivedAt)}{p.reference && `, ${p.reference}`}</span></span><form action={deletePayment.bind(null, p.id)}><Submit className="text-btn small" busy="Removing">Remove</Submit></form></li>)}</ul>
      )}
      {due > 0 && (
        <ActionForm action={recordPaymentAction.bind(null, number)} submit="Record payment" busy="Recording" buttonClass={o.status === "AWAITING_PAYMENT" ? "btn" : "btn quiet"} key={paid}>
          <div className="row2">
            <label className="field"><span>Amount received</span><input name="amount" type="text" inputMode="decimal" defaultValue={moneyInput(due)} required /></label>
            <label className="field"><span>How</span><select name="method" defaultValue={o.paymentSentVia ?? "Venmo"}>{[...Object.values(PAY_LABELS), "Other"].map((m) => <option key={m}>{m}</option>)}</select></label>
          </div>
          <label className="field"><span>Reference <span className="muted">(optional)</span></span><input name="reference" type="text" maxLength={120} /></label>
        </ActionForm>
      )}
    </section>
  );

  return (
    <>
      <Link className="crumb" href="/admin/orders">Orders</Link>
      <div className="head"><h1>Order #{o.number}</h1><span className="status">{STATUS_LABEL[o.status]}</span></div>
      <p>{o.user.name}, <a className="link" href={`mailto:${o.user.email}?subject=${encodeURIComponent(`PRODEAL order #${o.number}`)}`}>{o.user.email}</a><br /><span className="muted small">Requested {day(o.createdAt)}</span></p>
      {o.note && <p className="notice prose order-note">{o.note}</p>}

      {editable && (
        <section className="block">
          {o.status === "AWAITING_PAYMENT" ? null : <h2>{o.status === "REQUESTED" ? "Check and confirm" : "Prices"}</h2>}
          {rules}{conditions}
          {o.status === "AWAITING_PAYMENT" ? (
            <details className="fold"><summary>Change prices or the total<small>{moneyExact(o.confirmedTotal ?? 0)}</small></summary><div><OrderEditor order={o} programs={programs} action={confirmOrderAction.bind(null, number)} /></div></details>
          ) : <OrderEditor order={o} programs={programs} action={confirmOrderAction.bind(null, number)} />}
        </section>
      )}
      {o.status === "AWAITING_PAYMENT" && payment}

      {o.status === "PAYMENT_RECEIVED" && (
        <section className="block"><h2>Place it with the brand</h2><p>Buy the items below through your own account, then mark it ordered.</p>
          {rules}{conditions}
          <ActionForm action={status} submit="Mark ordered"><input type="hidden" name="status" value="ORDERED" /><Notify /></ActionForm>
        </section>
      )}
      {(o.status === "ORDERED" || o.status === "SHIPPED") && (
        <section className="block"><h2>{o.status === "ORDERED" ? "Add tracking" : "Another package?"}</h2>
          <ActionForm action={status} submit={o.status === "ORDERED" ? "Mark shipped" : "Add shipment"} buttonClass={o.status === "ORDERED" ? "btn" : "btn quiet"} resetOnDone key={o.shipments.length}>
            <input type="hidden" name="status" value="SHIPPED" />
            <div className="row2"><label className="field"><span>Carrier</span><input name="carrier" type="text" maxLength={60} placeholder="UPS" /></label><label className="field"><span>Tracking number</span><input name="tracking" type="text" maxLength={80} autoCapitalize="characters" /></label></div>
            <label className="field"><span>Tracking link</span><input name="trackingUrl" type="url" inputMode="url" placeholder="https://" /></label>
            <Notify />
          </ActionForm>
        </section>
      )}
      {o.status === "SHIPPED" && <section className="block"><h2>Has it arrived?</h2><ActionForm action={status} submit="Mark delivered"><input type="hidden" name="status" value="DELIVERED" /><Notify /></ActionForm></section>}

      {!editable && (
        <section className="block">
          <h2>Items</h2>
          <ActionForm action={saveCosts.bind(null, number)} submit="Save items" buttonClass="btn quiet small" key={o.items.map((i) => `${i.costCents} ${i.buyWith}`).join()}>
            <div className="lines">
              {o.items.map((i) => (
                <div className={`item-edit ${i.removed ? "removed" : ""}`} key={i.id}>
                  <div className="line"><Plate image={i.imageUrl ? { url: i.imageUrl, alt: "" } : null} sizes="72px" />
                    <div className="line-copy"><p className="title">{i.name}{i.isSample && <span className="muted"> (sample)</span>}</p><p className="muted">{[i.brandName, i.color, i.size && `Size ${i.size}`, `Qty ${i.quantity}`].filter(Boolean).join(", ")}</p>
                      <p className="num">{i.removed ? "Not supplied" : `${moneyExact((i.finalCents ?? 0) * i.quantity)}${i.sourceName ? `, quoted from ${i.sourceName}` : ""}`}</p>
                      {i.sourceUrl && <a className="link" href={i.sourceUrl} target="_blank" rel="noopener noreferrer">{hostOf(i.sourceUrl)}</a>}</div></div>
                  {!i.removed && <label className="field cost"><span>What each one cost you</span><input name={`cost:${i.id}`} type="text" inputMode="decimal" defaultValue={moneyInput(i.costCents)} /></label>}
                  {!i.removed && o.status === "PAYMENT_RECEIVED" && <BuyWith id={i.id} value={i.buyWith} programs={programs} />}
                </div>
              ))}
            </div>
          </ActionForm>
          <Sums totals={t} shippingCents={o.shippingCents} taxCents={o.taxCents} totalCents={t.totalCents} final={o.confirmedTotal !== null}>
            {settled && l.missingCosts === 0 && <div><dt>Your cost for the gear</dt><dd>{moneyExact(l.costCents)}</dd></div>}
          </Sums>
        </section>
      )}
      {o.status !== "AWAITING_PAYMENT" && payment}

      {o.shipments.length > 0 && <section className="block"><h2>Shipments</h2><ul className="rows" role="list">{o.shipments.map((s) => <li className="row" key={s.id}><strong>{s.carrier || "Shipment"} {s.trackingNumber}</strong>{s.url && <a className="link small" href={s.url} target="_blank" rel="noopener noreferrer">{hostOf(s.url)}</a>}</li>)}</ul></section>}

      <section className="block">
        <h2>History</h2>
        <ul className="history" role="list">{o.events.map((e) => <li key={e.id}><span className="muted num">{dayShort(e.createdAt)}</span><span>{e.status && STATUS_LABEL[e.status]}{e.status && e.text && ". "}{e.text}{e.internal && <span className="muted"> (only you see this)</span>}</span></li>)}</ul>
        <div>
          <details className="fold"><summary>Add a private note</summary><div><ActionForm action={addNote.bind(null, number)} submit="Add note" buttonClass="btn quiet" resetOnDone><label className="field"><span>Only you will see this</span><textarea name="text" maxLength={1000} required /></label></ActionForm></div></details>
          <details className="fold"><summary>Change the status by hand</summary><div>
            <ActionForm action={status} submit="Change status" buttonClass="btn quiet" key={o.status}>
              <label className="field"><span>Status</span><select name="status" defaultValue={o.status}>{[...ORDER_FLOW, "CANCELED" as const].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
              <label className="field"><span>Message to the customer <span className="muted">(optional)</span></span><textarea name="note" maxLength={500} /></label>
              <Notify />
            </ActionForm>
          </div></details>
        </div>
      </section>
    </>
  );
}
