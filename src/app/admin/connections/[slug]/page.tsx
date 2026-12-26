import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addOffer, addOffers, checkOffer, refreshRetail, removeOffer, saveProgramBrands, setUpConnection } from "@/app/actions/admin";
import { AddItem } from "@/components/admin/AddItem";
import { PastePage } from "@/components/admin/PastePage";
import { ActionForm } from "@/components/forms";
import { Icon } from "@/components/icons";
import { requireAdmin } from "@/lib/auth";
import { connectionDetail, connections, liveDetail, programBrands } from "@/lib/connection-status";
import { db } from "@/lib/db";
import { splitBrand } from "@/lib/listing";
import { moneyExact, moneyInput, percent } from "@/lib/money";
import { CHECK_DAYS } from "@/lib/pricing";
import { ago, dayShort, lastDay, plural, safeUrl, titleFromUrl } from "@/lib/text";

export const metadata: Metadata = { title: "Connection" };
/** Refreshing a whole store takes about a minute. */
export const maxDuration = 300;

export default async function Connection({ params, searchParams }: PageProps<"/admin/connections/[slug]">) {
  await requireAdmin();
  const [{ slug }, q] = await Promise.all([params, searchParams]);
  const one = (key: string) => (typeof q[key] === "string" ? q[key] : ""), shared = safeUrl(one("url"));
  const found = (await connections()).find((c) => c.provider.slug === slug);
  if (!found) notFound();
  const { provider: p, source: s, due, checkedAt, waiting } = found, own = p.kind === "BRAND";
  if (!s) {
    return (
      <>
        <Link className="crumb" href="/admin/connections">Connections</Link>
        <h1>{p.name}</h1>
        <ActionForm action={setUpConnection.bind(null, slug)} submit="Set it up" busy="Setting up"><p className="muted">{own ? "Its public store is read for you." : "The brands it carries are read from public stores for you."} Your price is worked out from the discount you enter.</p></ActionForm>
      </>
    );
  }

  const [items, names, live, brands] = await Promise.all([connectionDetail(s.id), db.brand.findMany({ select: { name: true }, orderBy: { name: "asc" } }), liveDetail(s.id), programBrands(s.id)]);
  const known = names.map((b) => b.name), on = brands.filter((b) => b.on), missing = on.filter((b) => b.catalogAt && !b.items), rated = brands.filter((b) => b.bps !== null).length;

  return (
    <>
      <Link className="crumb" href="/admin/connections">Connections</Link>
      <div className="head"><h1>{s.name}</h1><a className="btn quiet small" href={s.websiteUrl ?? p.siteUrl} target="_blank" rel="noopener noreferrer">Open site</a></div>
      <dl className="facts">
        <dt>Items</dt><dd>{own ? "Live, from its public store" : "Live, from public stores"}</dd>
        <dt>Last checked</dt><dd className="cap">{checkedAt ? ago(checkedAt) : "Not yet"}</dd>
        {!own && <><dt>Brands</dt><dd>{on.length.toLocaleString("en-US")}{waiting > 0 && `, ${waiting.toLocaleString("en-US")} not looked up yet`}</dd></>}
        <dt>In the shop</dt><dd>{live.inStock.toLocaleString("en-US")} in stock{live.soldOut > 0 && `, ${live.soldOut.toLocaleString("en-US")} sold out`}</dd>
        <dt>Your price</dt><dd>{s.defaultBps ? `${percent(s.defaultBps)} off the regular price, always an estimate` : rated ? "Brand by brand, always an estimate" : "No discount entered, so items show at retail"} <Link className="link" href={`/admin/sources/${s.id}`}>{s.defaultBps ? "Change" : "Enter one"}</Link></dd>
      </dl>
      {s.notes && <p className="muted small list-note prose">{s.notes}</p>}
      {(own || on.length > 0) && <div className="order-note"><ActionForm action={refreshRetail.bind(null, s.id)} submit="Refresh now" busy="Checking stores, about a minute" /></div>}

      {!own && (
        <section className="block" id="brands"><h2>Brands</h2>
          {brands.length === 0 ? <p className="muted">None yet. Add them with a list below and their items follow by themselves.</p> : (
            <div>
              <details className="fold"><summary>Brands on file<small>{plural(on.length, "brand")}{rated > 0 && `, ${rated} with their own discount`}</small></summary><div>
                <ActionForm action={saveProgramBrands.bind(null, s.id)} submit="Save brands" busy="Saving">
                  <p className="muted small">These start from {s.name}&rsquo;s public list, not from your account. There&rsquo;s nothing you need to go through. If you find you can&rsquo;t buy a brand there, uncheck it and it leaves the shop, unless another program has it. Type a discount where it isn&rsquo;t the usual one.</p>
                  <ul className="brand-rates" role="list">
                    {brands.map((b) => (
                      <li key={b.id}>
                        <input type="hidden" name="brand" value={b.id} />
                        <label className="check"><input type="checkbox" name="on" value={b.id} defaultChecked={b.on} /><span>{b.name}<br /><span className="muted small">{!b.catalogAt ? "Not looked up yet" : b.items ? plural(b.items, "item") : "Not found in stores"}</span></span></label>
                        <label className="rate"><span className="sr">{b.name}, % off</span><input name={`rate:${b.id}`} type="text" inputMode="decimal" placeholder={s.defaultBps ? String(s.defaultBps / 100) : ""} defaultValue={b.bps ? b.bps / 100 : ""} /><span aria-hidden="true">% off</span></label>
                      </li>
                    ))}
                  </ul>
                </ActionForm>
              </div></details>
              {missing.length > 0 && (
                <details className="fold"><summary>No reliable listings<small>{plural(missing.length, "brand")}</small></summary><div>
                  <p>{missing.map((b) => b.name).join(", ")}.</p>
                  <p className="muted small">Public stores show nothing with a clear price, size and photo, so nothing is in the shop and nothing is made up. A link sent through Request still works. They&rsquo;re looked up again each week.</p>
                </div></details>
              )}
            </div>
          )}
        </section>
      )}

      <section className="block"><h2>How it stays current</h2>
        <p>An item is checked when someone opens it, and all of them once a day. New items are looked for {own ? "daily" : "weekly, brand by brand"}.</p>
        <p className="muted small list-note">{own
          ? "Prices, sizes, stock and photos are what thenorthface.com shows anyone, read through Channel3, a product search service. They say nothing about your own account. Items on sale with no regular price given are left out."
          : `Regular prices, sizes, stock and photos are what the brands and outdoor shops show anyone, read through Channel3, a product search service. They aren’t ${s.name}’s own prices or stock.`} Channel3 may earn a commission when you buy through its links.</p>
      </section>

      {items.length > 0 && (
        <section className="block" id="items"><h2>{due ? `${due} to check again` : "Prices you entered"}</h2>
          {(
            <>
              <p className="muted small list-note">{due ? "Open each one, compare it, then mark it checked." : `Prices are worth another look after ${CHECK_DAYS} days.`}</p>
              <div>{items.map((o) => (
                <details className="fold offer-row" key={o.id} id={o.id} open={o.id === one("item")}>
                  <summary>
                    <span className="offer-line">
                      <span className={`plate ${o.product.images[0] ? "" : "empty"}`}>{/* eslint-disable-next-line @next/next/no-img-element */}
                        {o.product.images[0] ? <img src={o.product.images[0].url} alt="" loading="lazy" /> : <Icon name="mountain" />}</span>
                      <span>{o.product.name}<br /><span className="muted small">{[o.product.brand.name, o.product.status === "DRAFT" && "not in the shop", o.product.availability === "UNAVAILABLE" && "sold out"].filter(Boolean).join(", ")}</span>{o.due && <><br /><span className="small gone">{o.expiresAt && o.expiresAt <= new Date() ? `Ended ${dayShort(new Date(o.expiresAt.getTime() - 864e5))}` : o.lastVerifiedAt ? `Last checked ${dayShort(o.lastVerifiedAt)}` : "Not checked yet"}</span></>}</span>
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
                        {!o.product.retailIds.length && <label className="check"><input type="checkbox" name="soldOut" defaultChecked={o.product.availability === "UNAVAILABLE"} />It&rsquo;s sold out</label>}
                        {o.product.status === "DRAFT" && <label className="check"><input type="checkbox" name="publish" />Put it in the shop</label>}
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
      )}

      <section className="block"><h2>Know an exact price?</h2>
        <p className="muted small list-note">A price you&rsquo;ve seen in your account counts as confirmed and beats every estimate. None of this is needed day to day.</p>
        <div>
          <details className="fold" id="add" open={shared !== null}><summary>Add one item</summary><div>
            <AddItem action={addOffer.bind(null, s.id)} brands={known} prefill={{ url: shared ?? "", ...splitBrand(one("title") || (shared ? titleFromUrl(shared) : ""), known) }} />
          </div></details>
          {!own && <details className="fold" id="paste"><summary>Paste a whole page</summary><div>
            <p className="muted small">Open a brand or a search in your account, copy the whole page and paste it. Paste it again later to update.</p>
            <PastePage action={addOffers.bind(null, s.id)} brands={known} program={s.name} />
          </div></details>}
          {!own && <details className="fold"><summary>Bring in a list</summary><div>
            <ul className="rows bare" role="list">
              <li><Link className="row" href={`/admin/import?from=${s.id}`}><strong>Paste a brand list</strong><span className="muted small">One name per line, or a sheet with discounts</span></Link></li>
              <li><Link className="row" href={`/admin/import?from=${s.id}&kind=products`}><strong>Bring in a sheet of items</strong><span className="muted small">With sizes, colors and prices</span></Link></li>
            </ul>
          </div></details>}
        </div>
      </section>

      {p.whyNotLive && <section className="block"><h2>Why your account isn&rsquo;t linked</h2><p className="muted small">{p.whyNotLive} Your sign-in stays with you, and PRODEAL never asks for it.</p></section>}
      <datalist id="brands">{known.map((b) => <option key={b} value={b} />)}</datalist>
    </>
  );
}
