import type { Metadata } from "next";
import Link from "next/link";
import { Status } from "@/components/Trail";
import { requireUser } from "@/lib/auth";
import { optionsText } from "@/lib/message";
import { moneyExact } from "@/lib/money";
import { rangeText } from "@/lib/pricing";
import { myRequests } from "@/lib/requests";
import { dayShort } from "@/lib/text";

export const metadata: Metadata = { title: "Your gear" };

export default async function Requests() {
  const me = await requireUser();
  const requests = await myRequests(me.id);
  return (
    <div className="wrap page narrow">
      <h1>Your gear</h1>
      {requests.length === 0 ? (
        <div className="empty"><p>Whatever you ask for is kept here, from the first request to the day it arrives.</p><div className="pair"><Link className="btn small" href="/request">Request gear</Link><Link className="btn quiet small" href="/">See the brands</Link></div></div>
      ) : (
        <ul className="lines" role="list">
          {requests.map((r) => {
            const priced = r.totalCents !== null && r.status !== "REQUESTED" && r.status !== "DECLINED";
            return (
              <li key={r.number}><Link className="request-row" href={`/requests/${r.number}`}>
                <strong>{r.product}</strong><Status status={r.status} />
                <span className="muted small">{r.brandName}, {optionsText(r).toLowerCase()}</span>
                <span className="muted small num">{priced ? moneyExact(r.totalCents!) : r.status !== "DECLINED" && r.estLowCents !== null && r.estHighCents !== null ? `About ${rangeText(r.estLowCents * r.quantity, r.estHighCents * r.quantity)}` : dayShort(r.createdAt)}</span>
              </Link></li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
