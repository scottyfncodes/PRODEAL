import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { deleteBrand, saveBrand } from "@/app/actions/admin";
import { providerFor } from "@/lib/connections";
import { db } from "@/lib/db";
import { percent } from "@/lib/money";
import { day, lastDay } from "@/lib/text";
import { ActionForm } from "../forms";

type Editing = Prisma.BrandGetPayload<{ include: { offers: true } }>;

export async function BrandForm({ brand: b }: { brand?: Editing }) {
  const [sources, categories] = await Promise.all([
    db.discountSource.findMany({ orderBy: { name: "asc" } }),
    db.category.findMany({ orderBy: [{ kind: "asc" }, { sort: "asc" }] }),
  ]);
  return (
    <>
      <ActionForm action={saveBrand.bind(null, b?.id ?? null)} submit={b ? "Save" : "Add brand"} busy="Saving">
        <label className="field"><span>Name</span><input name="name" type="text" maxLength={80} required defaultValue={b?.name} /></label>
        <label className="field"><span>Website</span><input name="websiteUrl" type="url" inputMode="url" placeholder="https://" defaultValue={b?.websiteUrl ?? ""} /></label>
        <label className="field"><span>A line about them</span><textarea name="blurb" rows={3} maxLength={600} defaultValue={b?.blurb ?? ""} /></label>
        <div>
          <label className="check"><input type="checkbox" name="featured" defaultChecked={b?.featured} />Feature it on the home page</label>
          <label className="check"><input type="checkbox" name="hidden" defaultChecked={b?.hidden} />Hide it and its products from the shop</label>
        </div>
        <h2>Discounts</h2>
        <p className="muted small">Each program keeps its own terms for this brand. The shop uses the best one that applies.</p>
        <div>
          {sources.map((s) => {
            const o = b?.offers.find((x) => x.sourceId === s.id);
            return (
              <details className="fold" key={s.id}>
                <summary>{s.name}<small>{o ? (o.minBps ? `${percent(o.minBps)}${o.maxBps ? ` to ${percent(o.maxBps)}` : ""} off` : s.defaultBps ? `Usual ${percent(s.defaultBps)} off` : "Listed, rate not known") : "Not listed"}</small></summary>
                <div>
                  <input type="hidden" name="offer" value={s.id} />
                  <label className="check"><input type="checkbox" name={`listed:${s.id}`} defaultChecked={Boolean(o)} />This program carries {b?.name ?? "this brand"}</label>
                  <div className="row2">
                    <label className="field"><span>% off</span><input name={`min:${s.id}`} type="text" inputMode="decimal" placeholder={s.defaultBps ? `Usual ${percent(s.defaultBps)}` : "If you know it"} defaultValue={o?.minBps ? o.minBps / 100 : ""} /></label>
                    <label className="field"><span>Up to, if it varies</span><input name={`max:${s.id}`} type="text" inputMode="decimal" defaultValue={o?.maxBps ? o.maxBps / 100 : ""} /></label>
                  </div>
                  <label className="field"><span>Good through</span><input name={`until:${s.id}`} type="date" defaultValue={lastDay(o?.expiresAt ?? null)} /></label>
                  {s.recipientPolicy === "GIFTABLE_ONLY" && providerFor(s.slug)?.gift !== "item" && (
                    <fieldset>
                      <legend className="legend offer-legend">Friends and family event</legend>
                      <input type="hidden" name={`event:${s.id}`} value="1" />
                      <div className="row2">
                        <label className="field"><span>% off</span><input name={`giftRate:${s.id}`} type="text" inputMode="decimal" defaultValue={o?.giftBps ? o.giftBps / 100 : ""} /></label>
                        <label className="field"><span>Last day</span><input name={`giftUntil:${s.id}`} type="date" defaultValue={lastDay(o?.giftUntil ?? null)} /></label>
                      </div>
                    </fieldset>
                  )}
                  <fieldset><legend className="legend offer-legend">Doesn&rsquo;t apply to</legend><div className="swatches">{categories.map((c) => <label className="pill" key={c.id}><input type="checkbox" name={`excluded:${s.id}`} value={c.slug} defaultChecked={o?.excludedCategories.includes(c.slug)} /><span>{c.name}</span></label>)}</div></fieldset>
                  <label className="field"><span>Other exclusions, for your reference</span><input name={`exclusions:${s.id}`} type="text" maxLength={500} defaultValue={o?.exclusions ?? ""} /></label>
                  <label className="check"><input type="checkbox" name={`confirmed:${s.id}`} defaultChecked={o?.confidence === "CONFIRMED"} />I checked this at the source{o?.lastVerifiedAt && <span className="muted small">{day(o.lastVerifiedAt)}</span>}</label>
                </div>
              </details>
            );
          })}
        </div>
      </ActionForm>
      {b && (
        <div className="ends">
          {!b.hidden && <Link className="text-btn" href={`/brands/${b.slug}`}>See it in the shop</Link>}
          <ActionForm action={deleteBrand.bind(null, b.id)} submit="Delete" confirm={`Delete ${b.name} and its discounts?`} buttonClass="text-btn danger-text" className="" />
        </div>
      )}
    </>
  );
}
