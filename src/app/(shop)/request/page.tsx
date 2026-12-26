import type { Metadata } from "next";
import Link from "next/link";
import { requestItem } from "@/app/actions/shop";
import { ActionForm } from "@/components/forms";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { dayShort, hostOf, safeUrl, titleFromUrl } from "@/lib/text";

export const metadata: Metadata = { title: "Request an item" };

const STATE = { OPEN: "Being looked into", ADDED: "In the shop", DECLINED: "Not available" };

export default async function Request({ searchParams }: PageProps<"/request">) {
  const me = await requireUser();
  const { url, sent } = await searchParams;
  const given = typeof url === "string" ? url.slice(0, 2000) : "";
  const requests = await db.itemRequest.findMany({ where: { userId: me.id }, include: { product: { select: { slug: true, status: true } } }, orderBy: { createdAt: "desc" }, take: 50 });
  return (
    <div className="wrap page narrow">
      <div className="page-head">
        <h1>{sent === "1" ? "Got it" : "Request an item"}</h1>
        <p className="muted">{sent === "1" ? "You'll hear back with whether it can be had, and for how much. Send another below." : "Found it somewhere else? Paste the link, and you'll hear back with whether it can be had, and for how much."}</p>
      </div>
      <ActionForm key={requests[0]?.id} action={requestItem} submit="Send request" busy="Sending">
        <label className="field"><span>Link to the product</span><input name="url" type="url" inputMode="url" defaultValue={given} placeholder="https://" autoComplete="off" required /></label>
        <label className="field"><span>What is it?</span><input name="title" type="text" maxLength={160} defaultValue={safeUrl(given) ? titleFromUrl(safeUrl(given)!) : ""} placeholder="Brand and product name" /></label>
        <div className="row2">
          <label className="field"><span>Size</span><input name="size" type="text" maxLength={60} /></label>
          <label className="field"><span>Color</span><input name="color" type="text" maxLength={60} /></label>
        </div>
        <div className="row2">
          <label className="field"><span>Quantity</span><input name="quantity" type="number" inputMode="numeric" min={1} max={20} defaultValue={1} required /></label>
          <label className="field"><span>Retail price</span><input name="retail" type="text" inputMode="decimal" placeholder="If you saw it" /></label>
        </div>
        <label className="field"><span>Notes</span><textarea name="notes" maxLength={1000} /></label>
      </ActionForm>

      {requests.length > 0 && (
        <section className="section">
          <h2 className="h3">Asked for</h2>
          <ul className="lines" role="list">
            {requests.map((r) => (
              <li className="ask" key={r.id}>
                <div>
                  <p className="title">{r.title || hostOf(r.url)}</p>
                  <p className="muted small">{[hostOf(r.url), r.size && `Size ${r.size}`, r.color, dayShort(r.createdAt)].filter(Boolean).join(", ")}</p>
                  {r.reply && <p className="prose">{r.reply}</p>}
                </div>
                {r.status === "ADDED" && r.product?.status === "ACTIVE" ? <Link className="btn small" href={`/p/${r.product.slug}`}>See your price</Link> : <span className="status small" data-tone={r.status === "DECLINED" ? "off" : undefined}>{STATE[r.status]}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
