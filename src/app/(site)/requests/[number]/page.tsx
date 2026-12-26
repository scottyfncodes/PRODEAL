import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Answer, TakeBack } from "@/components/Answer";
import { Asked, Sums } from "@/components/Asked";
import { CopyButton } from "@/components/CopyButton";
import { SendIt } from "@/components/SendIt";
import { Status, Trail } from "@/components/Trail";
import { appUrl, requireUser } from "@/lib/auth";
import { STATUS_LABEL, STATUS_NOTE } from "@/lib/gear-status";
import { toOwner } from "@/lib/message";
import { moneyExact } from "@/lib/money";
import { myRequest } from "@/lib/requests";
import { ownerContact, payNote } from "@/lib/settings";
import { dayShort } from "@/lib/text";

export const metadata: Metadata = { title: "Request" };

export default async function RequestPage({ params, searchParams }: PageProps<"/requests/[number]">) {
  const me = await requireUser();
  const number = Number((await params).number);
  const r = Number.isInteger(number) && number > 0 && number < 2 ** 31 ? await myRequest(me.id, number) : null;
  if (!r) notFound();
  const [owner, pay] = await Promise.all([ownerContact(), r.status === "ACCEPTED" ? payNote() : ""]);
  const sent = (await searchParams).sent === "1" && r.status === "REQUESTED";
  const priced = r.totalCents !== null && r.status !== "REQUESTED";
  const said = r.events.filter((e) => e.text && !(e.status === "QUOTED" && e.text === "New price")).slice(-6);
  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{sent ? "Your request is in" : r.product}</h1>
        <p className="muted">{sent && `${r.product}. `}{r.brandName}, request #{r.number}, <Status status={r.status} /></p>
      </div>
      <div className="split">
        <div>
          <section className="block first">
            <p className="note">{sent ? `It’s saved. Let ${owner.name} know you sent it, and the message writes itself.` : STATUS_NOTE[r.status]}</p>
            {r.status === "REQUESTED" && <SendIt to={owner} message={toOwner(r, owner.name, appUrl())} quiet={!sent} />}
            {sent && <Link className="text-btn" href="/request">Request something else</Link>}
            {r.message && priced && r.status !== "DECLINED" && <p className="prose">{r.message}</p>}
            {r.status === "QUOTED" && <><Sums request={r} /><Answer number={r.number} total={r.totalCents!} label={moneyExact(r.totalCents!)} /></>}
            {r.status === "ACCEPTED" && (
              <>
                {pay ? <div className="pay-note"><h2 className="h3">How to pay {moneyExact(r.totalCents ?? 0)}</h2><p className="prose">{pay}</p></div> : <p>Ask {owner.name} how to pay the {moneyExact(r.totalCents ?? 0)}.</p>}
                <SendIt to={owner} message={toOwner(r, owner.name, appUrl(), !pay)} />
              </>
            )}
            {(r.status === "SHIPPED" || r.status === "COMPLETED") && (r.trackingNumber || r.trackingUrl) && (
              <div className="tracking">
                <p>{r.carrier && `${r.carrier} `}<span className="num">{r.trackingNumber}</span></p>
                <div className="pair">{r.trackingUrl && <a className="btn small" href={r.trackingUrl} target="_blank" rel="noopener noreferrer">Track it</a>}{r.trackingNumber && <CopyButton text={r.trackingNumber} label="Copy the tracking number" />}</div>
              </div>
            )}
          </section>
          {priced && r.status !== "QUOTED" && r.status !== "DECLINED" && <section className="block"><h2>The price</h2><Sums request={r} /></section>}
          <section className="block"><h2>What you asked for</h2><Asked request={r} />{r.status === "REQUESTED" && <TakeBack number={r.number} />}</section>
        </div>
        <aside className="panel">
          <h2 className="h3">{r.status === "DECLINED" ? "What happened" : "Where it is"}</h2>
          {r.status !== "DECLINED" && <Trail status={r.status} events={r.events} />}
          {said.length > 0 && <ul className="history" role="list">{said.map((e) => <li key={e.id}><time dateTime={e.createdAt.toISOString()} className="muted">{dayShort(e.createdAt)}</time><span>{e.status && <strong>{STATUS_LABEL[e.status]}. </strong>}{e.text}</span></li>)}</ul>}
          {(r.status === "DECLINED" || r.status === "COMPLETED") && <Link className="btn quiet" href="/request">Request something else</Link>}
        </aside>
      </div>
    </div>
  );
}
