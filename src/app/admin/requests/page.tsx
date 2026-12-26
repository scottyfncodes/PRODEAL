import type { Metadata } from "next";
import Link from "next/link";
import { declineRequest } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { dayShort, hostOf } from "@/lib/text";

export const metadata: Metadata = { title: "Requests" };

export default async function Requests() {
  await requireAdmin();
  const rows = await db.itemRequest.findMany({ include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  const open = rows.filter((r) => r.status === "OPEN").reverse(), closed = rows.filter((r) => r.status !== "OPEN");
  return (
    <>
      <h1>Requests</h1>
      {open.length === 0 ? <p>No one is waiting on you.</p> : (
        <ul className="rows" role="list">
          {open.map((r) => (
            <li className="request" key={r.id} id={r.id}>
              <div>
                <h2>{r.title || hostOf(r.url)}</h2>
                <p className="muted small">{r.user.name}, {dayShort(r.createdAt)}</p>
              </div>
              <dl className="facts">
                <dt>Link</dt><dd><a className="link" href={r.url} target="_blank" rel="noopener noreferrer">{hostOf(r.url)}</a></dd>
                {r.size && <><dt>Size</dt><dd>{r.size}</dd></>}
                {r.color && <><dt>Color</dt><dd>{r.color}</dd></>}
                <dt>Quantity</dt><dd>{r.quantity}</dd>
                {r.retailCents !== null && <><dt>Retail</dt><dd>{money(r.retailCents)}</dd></>}
                {r.notes && <><dt>Notes</dt><dd className="prose">{r.notes}</dd></>}
              </dl>
              <Link className="btn" href={`/admin/products/new?request=${r.id}`}>Add it to the shop</Link>
              <details className="fold"><summary>Can&rsquo;t get it</summary><div>
                <ActionForm action={declineRequest.bind(null, r.id)} submit="Let them know" buttonClass="btn quiet"><label className="field"><span>Say why, if you like</span><textarea name="reply" maxLength={1000} /></label></ActionForm>
              </div></details>
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 && <section className="block closed"><h2>Answered</h2><ul className="rows" role="list">{closed.map((r) => <li className="row split-row" key={r.id}><span><strong>{r.title || hostOf(r.url)}</strong><br /><span className="muted small">{r.user.name}, {dayShort(r.createdAt)}</span></span>{r.status === "ADDED" && r.productId ? <Link className="link small" href={`/admin/products/${r.productId}`}>In the shop</Link> : <span className="muted small">{r.status === "ADDED" ? "Added" : "Couldn't get it"}</span>}</li>)}</ul></section>}
    </>
  );
}
