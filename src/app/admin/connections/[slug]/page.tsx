import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addOffer, checkOffer, endEvent, removeOffer, saveEvent, setUpConnection } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { Icon } from "@/components/icons";
import { requireAdmin } from "@/lib/auth";
import { connectionDetail, connections } from "@/lib/connection-status";
import { RULES_READ } from "@/lib/connections";
import { db } from "@/lib/db";
import { moneyExact, moneyInput, percent } from "@/lib/money";
import { GIFT_DAYS } from "@/lib/pricing";
import { day, dayShort, lastDay, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Connection" };

const SHOPPER = {
  UNREVIEWED: "Estimates only, until you say what its rules allow",
  ALLOWED: "Everything from it, because you marked it as fine to buy for others",
  GIFTABLE_ONLY: { item: "Items you’ve marked giftable", event: "Brands running a friends and family event", any: "Giftable items and friends and family events" },
  MEMBER_ONLY: "Nothing, it’s all just for you",
};

export default async function Connection({ params }: PageProps<"/admin/connections/[slug]">) {
  await requireAdmin();
  const { slug } = await params;
  const found = (await connections()).find((c) => c.provider.slug === slug);
  if (!found) notFound();
  const { provider: p, source: s, brands, due } = found;
  const rules = (
    <section className="block"><h2>Its rules</h2>
      {s?.restrictions && <p>{s.restrictions}</p>}
      <ul className="rules" role="list">{p.rules.map((r) => <li key={r.text}>{r.text} <a className="link" href={r.url} target="_blank" rel="noopener noreferrer">{r.page}</a></li>)}</ul>
      <p className="muted small list-note">Looked up {day(RULES_READ)}.{p.rules.some((r) => r.secondhand) && " Some of these pages can’t be read automatically, so they’re summed up from search results. Read them yourself before you rely on them."}</p>
      {s && <><h3>Why there&rsquo;s no live link</h3><p className="muted small">{p.whyNotLive}</p></>}
    </section>
  );
  if (!s) {
    return (
      <>
        <Link className="crumb" href="/admin/connections">Connections</Link>
        <h1>{p.name}</h1>
        <ActionForm action={setUpConnection.bind(null, slug)} submit="Set it up" busy="Setting up"><p className="muted">{p.whyNotLive} You&rsquo;ll bring in its brands and prices yourself.</p></ActionForm>
        {rules}
      </>
    );
  }

  const [{ items, events }, names] = await Promise.all([connectionDetail(s.id), db.brand.findMany({ select: { name: true }, orderBy: { name: "asc" } })]);
  const giftOnly = s.recipientPolicy === "GIFTABLE_ONLY", byItem = giftOnly && p.gift === "item", byEvent = giftOnly && p.gift === "event";
  const policy = SHOPPER[s.recipientPolicy];
  const brandList = <datalist id="brands">{names.map((b) => <option key={b.name} value={b.name} />)}</datalist>;

  return (
    <>
      <Link className="crumb" href="/admin/connections">Connections</Link>
      <div className="head"><h1>{s.name}</h1><a className="btn quiet small" href={s.websiteUrl ?? p.siteUrl} target="_blank" rel="noopener noreferrer">Open site</a></div>
      <dl className="facts">
        <dt>Live link</dt><dd>None for members</dd>
        <dt>Last updated</dt><dd>{s.refreshedAt ? `${day(s.refreshedAt)}, by hand` : "Not yet"}</dd>
        <dt>On file</dt><dd>{plural(brands, "brand")}{s.reportedBrandCount ? ` of about ${s.reportedBrandCount.toLocaleString("en-US")}` : ""}, {plural(items.length, "item")}</dd>
        <dt>Shoppers see</dt><dd>{typeof policy === "string" ? policy : policy[p.gift ?? "any"]}</dd>
      </dl>
      {s.recipientPolicy === "UNREVIEWED" && <ActionForm className="form order-note" action={setUpConnection.bind(null, slug)} submit="Use its published rules" busy="Saving" />}

      <section className="block" id="items"><h2>{due ? `${due} to check again` : "Items"}</h2>
        {items.length === 0 ? <p className="muted">Nothing from {s.name} yet. Add an item below, or bring in a list.</p> : (
          <>
            <p className="muted small list-note">{due ? `Open each one, compare it, then mark it checked. ` : ""}{byItem ? `A giftable mark counts for ${GIFT_DAYS} days. After that the price is yours alone until you look again.` : `Prices are worth another look after ${GIFT_DAYS} days.`}</p>
            <div>{items.map((o) => (
              <details className="fold offer-row" key={o.id}>
                <summary>
                  <span className="offer-line">
                    <span className={`plate ${o.product.images[0] ? "" : "empty"}`}>{/* eslint-disable-next-line @next/next/no-img-element */}
                      {o.product.images[0] ? <img src={o.product.images[0].url} alt="" loading="lazy" /> : <Icon name="mountain" />}</span>
                    <span>{o.product.name}<br /><span className="muted small">{o.product.brand.name}{o.giftable ? ", giftable" : ", just for you"}</span>{o.due && <><br /><span className="small gone">{o.expiresAt && o.expiresAt <= new Date() ? `Ended ${dayShort(new Date(o.expiresAt.getTime() - 864e5))}` : o.lastVerifiedAt ? `Last checked ${dayShort(o.lastVerifiedAt)}` : "Not checked yet"}</span></>}</span>
                  </span>
                  <small className="num">{o.priceCents !== null ? moneyExact(o.priceCents) : o.bps !== null ? `${percent(o.bps)} off` : "No price"}</small>
                </summary>
                <div>
                  <ActionForm action={checkOffer.bind(null, o.id)} submit="Checked today" busy="Saving" footer={o.url ? <a className="text-btn" href={o.url} target="_blank" rel="noopener noreferrer">Open it there</a> : null}>
                    <div className="row2">
                      <label className="field"><span>Your price</span><input name="price" type="text" inputMode="decimal" defaultValue={moneyInput(o.priceCents)} placeholder={o.bps ? `${percent(o.bps)} off` : ""} /></label>
                      <label className="field"><span>Last day, if it ends</span><input name="until" type="date" defaultValue={lastDay(o.expiresAt)} /></label>
                    </div>
                    <p className="muted small">Retail {moneyExact(o.product.msrpCents)}</p>
                    <div>
                      {byItem && <label className="check"><input type="checkbox" name="giftable" defaultChecked={o.giftSeenAt !== null} />It has the Giftable tag</label>}
                      {o.product.status === "DRAFT" && byItem && <label className="check"><input type="checkbox" name="publish" />If it&rsquo;s giftable, put it in the shop</label>}
                    </div>
                  </ActionForm>
                  <div className="ends flush">
                    <Link className="text-btn" href={`/admin/products/${o.productId}`}>Edit the item</Link>
                    <ActionForm action={removeOffer.bind(null, o.id)} submit="Remove this price" confirm={`Remove ${s.name}'s price for ${o.product.name}?`} buttonClass="text-btn danger-text" className="" />
                  </div>
                </div>
              </details>
            ))}</div>
          </>
        )}
      </section>

      {byEvent && (
        <section className="block"><h2>Friends and family events</h2>
          <p className="muted small list-note">While a brand&rsquo;s event runs, its gear shows in the shop at the event&rsquo;s discount, as an estimate. It stops by itself after the last day.</p>
          {events.length > 0 && <ul className="rows" role="list">{events.map((e) => <li className="row split-row" key={e.id}><span><strong>{e.brand.name}</strong><br /><span className="muted small">{e.giftBps !== null && `${percent(e.giftBps)} off, `}through {day(new Date(e.giftUntil!.getTime() - 864e5))}</span></span><ActionForm action={endEvent.bind(null, e.id)} submit="End it" className="" buttonClass="text-btn" /></li>)}</ul>}
          <div><details className="fold"><summary>Add an event</summary><div>
            <ActionForm action={saveEvent.bind(null, s.id)} submit="Save event" busy="Saving" resetOnDone>
              <label className="field"><span>Brand</span><input name="brand" type="text" list="brands" maxLength={80} autoComplete="off" required /></label>
              <div className="row2">
                <label className="field"><span>% off for friends</span><input name="rate" type="text" inputMode="decimal" required /></label>
                <label className="field"><span>Last day</span><input name="until" type="date" required /></label>
              </div>
            </ActionForm>
          </div></details></div>
        </section>
      )}

      <section className="block"><h2>Bring things in</h2>
        <details className="fold"><summary>Add one item</summary><div>
          <ActionForm action={addOffer.bind(null, s.id)} submit="Add item" busy="Adding" resetOnDone>
            <label className="field"><span>Link to it there</span><input name="url" type="url" inputMode="url" placeholder="https://" /><small className="hint">Only you see it</small></label>
            <label className="field"><span>Brand</span><input name="brand" type="text" list="brands" maxLength={80} autoComplete="off" required /></label>
            <label className="field"><span>Name</span><input name="name" type="text" maxLength={160} required /></label>
            <div className="row2">
              <label className="field"><span>Retail price</span><input name="msrp" type="text" inputMode="decimal" required /></label>
              <label className="field"><span>Your price</span><input name="price" type="text" inputMode="decimal" required /></label>
            </div>
            <div className="row2">
              <label className="field"><span>Sizes</span><input name="sizes" type="text" placeholder="S, M, L" /></label>
              <label className="field"><span>Colors</span><input name="colors" type="text" placeholder="Black, Pine" /></label>
            </div>
            <label className="field"><span>Last day, if it ends</span><input name="until" type="date" /></label>
            {byItem ? (
              <div>
                <label className="check"><input type="checkbox" name="giftable" />It has the Giftable tag</label>
                <label className="check"><input type="checkbox" name="publish" />If it&rsquo;s giftable, put it in the shop</label>
              </div>
            ) : giftOnly || s.recipientPolicy === "MEMBER_ONLY" ? <p className="muted small">This price stays with you. It never shows in the shop.</p> : <label className="check"><input type="checkbox" name="publish" />Put it in the shop</label>}
          </ActionForm>
        </div></details>
        <ul className="rows bare" role="list">
          <li><Link className="row" href={`/admin/import?from=${s.id}`}><strong>Paste your brand list</strong><span className="muted small">One name per line, or a sheet with discounts</span></Link></li>
          <li><Link className="row" href={`/admin/import?from=${s.id}&kind=products`}><strong>Bring in a sheet of items</strong><span className="muted small">Many at once, with sizes, colors and prices</span></Link></li>
        </ul>
        <p className="muted small list-note">Photos on {s.name} aren&rsquo;t yours to reuse. Add the brand&rsquo;s own, or one you took, from the item&rsquo;s page.</p>
      </section>

      {rules}
      <div className="ends"><Link className="text-btn" href={`/admin/sources/${s.id}`}>Change what its rules allow</Link></div>
      {brandList}
    </>
  );
}
