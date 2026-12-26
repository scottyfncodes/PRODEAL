import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProDealSite } from "@/components/admin/ProDealSite";
import { NoteForm, QuoteForm, StatusForm } from "@/components/admin/RequestForms";
import { Asked, Sums } from "@/components/Asked";
import { Back } from "@/components/Back";
import { SendIt } from "@/components/SendIt";
import { Status } from "@/components/Trail";
import { appUrl, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { OWNER_NEXT, STATUS_LABEL } from "@/lib/gear-status";
import { toRequester } from "@/lib/message";
import { dealText } from "@/lib/pricing";
import { day, dayShort, hostOf } from "@/lib/text";

export const metadata: Metadata = { title: "Request" };

const ProductPage = ({ url }: { url: string }) => <a className="link" href={url} target="_blank" rel="noopener noreferrer">{hostOf(url)}</a>;

export default async function AdminRequest({ params, searchParams }: PageProps<"/admin/requests/[number]">) {
  await requireAdmin();
  const number = Number((await params).number);
  if (!Number.isInteger(number) || number < 1 || number >= 2 ** 31) notFound();
  const [r, programs] = await Promise.all([
    db.gearRequest.findUnique({ where: { number }, include: { user: { select: { name: true, email: true } }, brand: true, events: { orderBy: { createdAt: "asc" } } } }),
    db.program.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, websiteUrl: true } }),
  ]);
  if (!r) notFound();
  const moved = (await searchParams).now === r.status;
  const who = r.user.name.split(" ")[0], quoted = r.totalCents !== null && r.checkedAt !== null;
  // Once it's quoted, the one chosen for this order. Before that, wherever the brand lives.
  const site = programs.find((p) => (quoted ? p.name === r.programName : p.id === r.brand?.programId));
  const open = r.status === "REQUESTED" || r.status === "QUOTED" || r.status === "ACCEPTED" || r.status === "DECLINED";
  const tracking = { carrier: r.carrier, trackingNumber: r.trackingNumber, trackingUrl: r.trackingUrl };
  const quoteForm = (
    <QuoteForm
      key={r.updatedAt.getTime()} number={r.number} quantity={r.quantity} who={who}
      programs={programs}
      start={{ program: quoted ? (programs.find((p) => p.name === r.programName)?.id ?? "none") : (r.brand?.programId ?? ""), priceCents: r.priceCents, shippingCents: r.shippingCents, taxCents: r.taxCents, message: r.message }}
    />
  );
  const finished = r.status === "COMPLETED" || r.status === "DECLINED";
  const statusForm = <StatusForm key={r.status} number={r.number} status={r.status} who={who} quoted={quoted} tracking={tracking} />;
  const tell = r.status !== "REQUESTED" && (
    <section className="block tell">
      <h2>{moved ? `${STATUS_LABEL[r.status]}. Now tell ${who}` : `Tell ${who}`}</h2>
      <p className="muted">{emailConfigured() ? "They’ve been emailed. You can text them too." : "The words are ready. Pick how to send them."}</p>
      <SendIt to={{ email: r.user.email, phone: "" }} message={toRequester(r, r.user.name, appUrl())} quiet={!moved} />
    </section>
  );
  const next = r.status !== "REQUESTED" && !finished && <section className="block"><h2>Next</h2>{OWNER_NEXT[r.status] && <p className="muted">{OWNER_NEXT[r.status]!.note}{r.status === "PAID" && r.url ? <> on <ProductPage url={r.url} />, or in your own account.</> : "."}</p>}{statusForm}</section>;
  return (
    <>
      <Back to="/admin" label="Back to requests" />
      <h1>{r.product}</h1>
      <p className="muted under">{r.brandName}, #{r.number}, asked by {r.user.name} on {dayShort(r.createdAt)}. <Status status={r.status} owner /></p>

      {moved ? <>{tell}{next}</> : <>{next}{tell}</>}

      <section className="block">
        <h2>What they want</h2>
        <Asked request={r}>
          <div><dt>Pro deal site</dt><dd>{site ? <ProDealSite program={site} /> : quoted ? r.programName || "None, an ordinary purchase" : r.brand ? <Link className="link" href={`/admin/brands/${r.brand.id}`}>Choose one for {r.brand.name}</Link> : "Not a brand in your directory"}</dd></div>
        </Asked>
        {r.brand && r.brand.minBps !== null && <p className="muted small">{r.brand.name} is usually {dealText(r.brand)} off{r.brand.confirmedAt ? `, checked ${day(r.brand.confirmedAt)}` : ", not confirmed"}. <Link className="link" href={`/admin/brands/${r.brand.id}`}>Edit the brand</Link></p>}
        {r.brand && (r.brand.exclusions || r.brand.restrictions) && <p className="notice prose">{[r.brand.exclusions && `Not included: ${r.brand.exclusions}`, r.brand.restrictions].filter(Boolean).join("\n")}</p>}
      </section>

      {r.status === "REQUESTED" && (
        <>
          <section className="block"><h2>Quote it</h2><p className="muted">Check the price and stock {site ? `on ${site.name}` : "in your own account"} first{r.url && <>, or on <ProductPage url={r.url} /></>}.</p>{quoteForm}</section>
          <details className="fold"><summary>Decline it</summary><div><StatusForm number={r.number} status={r.status} who={who} quoted={false} tracking={tracking} options={["DECLINED"]} /></div></details>
        </>
      )}

      {r.status !== "REQUESTED" && (
        <>
          {quoted && (
            <section className="block">
              <h2>The price</h2>
              <Sums request={r} />
              <p className="muted small">Bought through {r.programName || "an ordinary purchase"}. You checked stock on {day(r.checkedAt!)}.{r.paidVia && ` Paid by ${r.paidVia}.`}</p>
            </section>
          )}
          {finished && <details className="fold"><summary>Change its status</summary><div>{statusForm}</div></details>}
          {open && <details className="fold"><summary>{quoted ? "Change the price" : "Quote it after all"}{r.status === "ACCEPTED" && <small>They&rsquo;ll have to say yes again</small>}</summary><div>{quoteForm}</div></details>}
        </>
      )}

      <section className="block">
        <h2>History</h2>
        <ul className="history" role="list">
          {r.events.map((e) => <li key={e.id}><time dateTime={e.createdAt.toISOString()} className="muted">{dayShort(e.createdAt)}</time><span>{e.status && <strong>{STATUS_LABEL[e.status]}{e.text ? ". " : ""}</strong>}{e.text}{e.internal && <span className="muted"> (only you)</span>}</span></li>)}
        </ul>
        <NoteForm number={r.number} />
      </section>
    </>
  );
}
