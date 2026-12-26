import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { Fragment } from "react";
import { deleteProduct, saveProduct } from "@/app/actions/admin";
import { compareSizes, pricingInclude, priceOf, readSpecs } from "@/lib/catalog";
import { db } from "@/lib/db";
import { money, moneyExact, moneyInput, percent } from "@/lib/money";
import type { Rejection } from "@/lib/pricing";
import { ago, day, lastDay } from "@/lib/text";
import { ActionForm } from "../forms";
import { PhotoField } from "./PhotoField";

export const editInclude = {
  ...pricingInclude,
  images: { orderBy: { sort: "asc" } },
  variants: { orderBy: { sort: "asc" } },
  collections: true,
  categories: { include: { category: true } },
} satisfies Prisma.ProductInclude;
type Editing = Prisma.ProductGetPayload<{ include: typeof editInclude }>;

const WHY: Record<Rejection["why"], string> = {
  inactive: "turned off", expired: "expired", excluded: "excluded", "no-rate": "no discount entered", "above-retail": "not below retail", "may-not-carry": "may not carry it",
};

export interface Prefill { request?: string; url?: string; name?: string; brand?: string; msrp?: string; sizes?: string; colors?: string }

export async function ProductForm({ product: p, prefill = {} }: { product?: Editing; prefill?: Prefill }) {
  const [sources, categories, collections, brands] = await Promise.all([
    db.discountSource.findMany({ orderBy: { name: "asc" } }),
    db.category.findMany({ orderBy: [{ kind: "asc" }, { sort: "asc" }] }),
    db.collection.findMany({ orderBy: { sort: "asc" } }),
    db.brand.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const price = p && priceOf(p);
  const inCategory = new Set(p?.categories.map((c) => c.categoryId)), onShelf = new Set(p?.collections.map((c) => c.collectionId));
  const sizes = [...new Set(p?.variants.map((v) => v.size).filter(Boolean))].sort(compareSizes), colors = [...new Set(p?.variants.map((v) => v.color).filter(Boolean))];
  // Programs that already know this brand come first, since those are the ones that can price it.
  const knows = new Set([...(p?.offers.map((o) => o.sourceId) ?? []), ...(p?.brand.offers.map((o) => o.sourceId) ?? [])]);
  const ordered = [...sources].sort((a, b) => Number(knows.has(b.id)) - Number(knows.has(a.id)));

  return (
    <>
      {price && (
        <p className="notice price-now">
          {price.cents === null ? `No discount yet, so the shop shows ${money(p.msrpCents)} retail.` : `The shop shows ${money(price.cents)}, ${price.state === "CONFIRMED" ? "verified" : "as an estimate"} (${percent(Math.round(price.savingsBps / 100) * 100)} off), from ${price.sourceName === "Your price" ? "the price you set" : price.sourceName}.`}
          {price.candidates.length < 2 && price.rejected.length > 0 && ` Not used: ${price.rejected.map((r) => `${r.sourceName} (${WHY[r.why]})`).join(", ")}.`}
        </p>
      )}
      {price && price.candidates.length > 1 && (
        <dl className="facts price-now" aria-label="Every program's price">
          {price.candidates.map((c) => <Fragment key={c.sourceId}><dt>{c.sourceName}</dt><dd className="num">{c.cents === price.candidates[0].cents && c.state === price.candidates[0].state ? <strong>{moneyExact(c.cents)}, best</strong> : moneyExact(c.cents)}<span className="muted">, {c.state === "CONFIRMED" ? "checked" : "estimated"}</span></dd></Fragment>)}
          {price.rejected.map((r) => <Fragment key={r.sourceId}><dt>{r.sourceName}</dt><dd className="muted">{WHY[r.why][0].toUpperCase() + WHY[r.why].slice(1)}</dd></Fragment>)}
        </dl>
      )}
      {p && p.retailIds.length > 0 && <p className="notice price-now">Kept current from {p.retailStore ?? "its public store"}{p.retailAt && `, last checked ${ago(p.retailAt)}`}. Retail price, sizes, colors and stock follow the store, so a change to them here won&rsquo;t last. <a className="link" href={`/admin/products/${p.id}/store`} target="_blank" rel="noopener noreferrer">Open it at the store</a></p>}
      <ActionForm action={saveProduct.bind(null, p?.id ?? null)} submit={p ? "Save" : "Add product"} busy="Saving" className="form product-form">
        {prefill.request && <input type="hidden" name="request" value={prefill.request} />}
        <label className="field"><span>Link to it at the brand or shop</span><input name="sourceUrl" type="url" inputMode="url" placeholder="https://" defaultValue={p?.sourceUrl ?? prefill.url ?? ""} /></label>
        <label className="field"><span>Brand</span><input name="brand" type="text" list="brands" maxLength={80} autoComplete="off" required defaultValue={p?.brand.name ?? prefill.brand ?? ""} /></label>
        <datalist id="brands">{brands.map((b) => <option key={b.name} value={b.name} />)}</datalist>
        <label className="field"><span>Name</span><input name="name" type="text" maxLength={160} required defaultValue={p?.name ?? prefill.name ?? ""} /></label>
        <div className="field"><span>Photos</span><PhotoField initial={p?.images.map((i) => i.url) ?? []} /></div>
        <div className="row2">
          <label className="field"><span>Retail price</span><input name="msrp" type="text" inputMode="decimal" required defaultValue={p ? moneyInput(p.msrpCents) : (prefill.msrp ?? "")} /></label>
          <label className="field"><span>Your set price</span><input name="override" type="text" inputMode="decimal" placeholder="Optional" defaultValue={moneyInput(p?.overrideCents)} aria-describedby="set-hint" /></label>
        </div>
        <p className="muted small" id="set-hint">A set price beats every program and shows as verified. Leave it empty to let the programs below decide.</p>
        <div className="row2">
          <label className="field"><span>In the shop?</span><select name="status" defaultValue={p?.status ?? "ACTIVE"}><option value="ACTIVE">Yes, show it</option><option value="DRAFT">Not yet</option><option value="ARCHIVED">Put away</option></select></label>
          <label className="field"><span>Stock</span><select name="availability" defaultValue={p?.availability ?? "UNKNOWN"}><option value="UNKNOWN">Not checked</option><option value="AVAILABLE">Available</option><option value="UNAVAILABLE">Not available</option></select></label>
        </div>

        <div>
          <details className="fold"><summary>Program prices<small>{p?.offers.length ? `${p.offers.length} entered` : "From each discount source"}</small></summary><div>
            {ordered.map((s) => {
              const o = p?.offers.find((x) => x.sourceId === s.id);
              return (
                <fieldset className="form offer" key={s.id}>
                  <legend className="legend">{s.name}</legend>
                  <input type="hidden" name="offer" value={s.id} />
                  <div className="row2">
                    <label className="field"><span>Exact price</span><input name={`offerPrice:${s.id}`} type="text" inputMode="decimal" defaultValue={moneyInput(o?.priceCents)} /></label>
                    <label className="field"><span>Or % off</span><input name={`offerRate:${s.id}`} type="text" inputMode="decimal" defaultValue={o?.bps ? o.bps / 100 : ""} /></label>
                  </div>
                  <label className="field"><span>Good through</span><input name={`offerUntil:${s.id}`} type="date" defaultValue={lastDay(o?.expiresAt ?? null)} /></label>
                  <label className="check"><input type="checkbox" name={`offerConfirmed:${s.id}`} defaultChecked={o?.confidence === "CONFIRMED"} />I checked this price at the source</label>
                  <label className="check"><input type="checkbox" name={`offerExcluded:${s.id}`} defaultChecked={o?.excluded} />This program excludes it</label>
                </fieldset>
              );
            })}
          </div></details>
          <details className="fold" open={!p}><summary>Sizes and colors<small>{[sizes.length && `${sizes.length} sizes`, colors.length && `${colors.length} colors`].filter(Boolean).join(", ") || "None"}</small></summary><div>
            <label className="field"><span>Sizes</span><input name="sizes" type="text" placeholder="S, M, L, XL" defaultValue={p ? sizes.join(", ") : (prefill.sizes ?? "")} /></label>
            <label className="field"><span>Colors</span><input name="colors" type="text" placeholder="Black, Pine" defaultValue={p ? colors.join(", ") : (prefill.colors ?? "")} /></label>
            {p && p.variants.length > 0 && <div className="stock">{p.variants.map((v) => <label key={v.id}><span>{[v.size, v.color].filter(Boolean).join(", ")}</span><select name={`stock:${v.id}`} defaultValue={v.availability}><option value="UNKNOWN">Not checked</option><option value="AVAILABLE">Available</option><option value="UNAVAILABLE">Not available</option></select></label>)}</div>}
          </div></details>
          <details className="fold" open={!p}><summary>Categories<small>{p?.categories.map((c) => c.category.name).join(", ")}</small></summary><div>
            <div className="swatches">{categories.map((c) => <label className="pill" key={c.id}><input type="checkbox" name="category" value={c.id} defaultChecked={inCategory.has(c.id)} /><span>{c.name}</span></label>)}</div>
          </div></details>
          <details className="fold"><summary>Collections<small>{collections.filter((c) => onShelf.has(c.id)).map((c) => c.title).join(", ")}</small></summary><div>
            <div className="swatches">{collections.map((c) => <label className="pill" key={c.id}><input type="checkbox" name="collection" value={c.id} defaultChecked={onShelf.has(c.id)} /><span>{c.title}</span></label>)}</div>
            <label className="check"><input type="checkbox" name="featured" defaultChecked={p?.featured} />Feature it on the home page</label>
          </div></details>
          <details className="fold"><summary>Description and details</summary><div>
            <label className="field"><span>Description</span><textarea name="description" rows={5} maxLength={4000} defaultValue={p?.description} /></label>
            <label className="field"><span>Details, one per line</span><textarea name="specs" rows={5} placeholder={"Weight: 15 oz\nFabric: Waxed cotton"} defaultValue={p ? readSpecs(p.specs).map((s) => `${s.label}: ${s.value}`).join("\n") : ""} /></label>
            <label className="field"><span>Add a photo by link</span><input name="imageUrl" type="url" inputMode="url" placeholder="https://" /></label>
          </div></details>
          <details className="fold"><summary>More about your set price</summary><div>
            <label className="field"><span>Good through</span><input name="overrideUntil" type="date" defaultValue={lastDay(p?.overrideUntil ?? null)} /></label>
            <label className="field"><span>Why, for your own memory</span><input name="overrideNote" type="text" maxLength={200} defaultValue={p?.overrideNote ?? ""} /></label>
          </div></details>
        </div>
        {p && price?.state === "CONFIRMED" && <label className="check"><input type="checkbox" name="recheck" />I checked the price again today{p.lastVerifiedAt && <span className="muted small">Last {day(p.lastVerifiedAt)}</span>}</label>}
      </ActionForm>
      {p && (
        <div className="ends">
          {p.status === "ACTIVE" && <Link className="text-btn" href={`/p/${p.slug}`}>See it in the shop</Link>}
          <ActionForm action={deleteProduct.bind(null, p.id)} submit="Delete" confirm={`Delete ${p.name}? Past orders keep their own record of it.`} buttonClass="text-btn danger-text" className="" />
        </div>
      )}
    </>
  );
}
