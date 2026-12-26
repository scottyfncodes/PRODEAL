import type { Brand } from "@prisma/client";
import Link from "next/link";
import { deleteBrand, saveBrand } from "@/app/actions/admin";
import { CATEGORIES } from "@/lib/categories";
import { db } from "@/lib/db";
import { day } from "@/lib/text";
import { ActionForm } from "../forms";

const bps = (n: number | null | undefined) => (n ? n / 100 : "");

export async function BrandForm({ brand: b }: { brand?: Brand }) {
  const programs = await db.program.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <>
      <ActionForm action={saveBrand.bind(null, b?.id ?? null)} submit={b ? "Save" : "Add brand"} busy="Saving">
        <label className="field"><span>Name</span><input name="name" type="text" maxLength={80} required defaultValue={b?.name} /></label>
        <div className="row2">
          <label className="field"><span>Usual % off</span><input name="min" type="text" inputMode="decimal" placeholder="40" defaultValue={bps(b?.minBps)} /></label>
          <label className="field"><span>Up to, if it varies</span><input name="max" type="text" inputMode="decimal" defaultValue={bps(b?.maxBps)} /></label>
        </div>
        <label className="field"><span>Official website</span><input name="websiteUrl" type="text" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://" defaultValue={b?.websiteUrl ?? ""} /></label>
        <label className="field"><span>Program, only you see this</span><select name="program" defaultValue={b?.programId ?? ""}><option value="">None</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field"><span>What the discount leaves out</span><textarea name="exclusions" rows={2} maxLength={600} placeholder="Sale items, new releases" defaultValue={b?.exclusions} /></label>
        <label className="field"><span>Limits on buying</span><textarea name="restrictions" rows={2} maxLength={600} placeholder="Two of each item a year" defaultValue={b?.restrictions} /></label>
        <fieldset><legend className="legend">What they make</legend><div className="swatches">{CATEGORIES.map((c) => <label className="pill" key={c.slug}><input type="checkbox" name="category" value={c.slug} defaultChecked={b?.categories.includes(c.slug)} /><span>{c.name}</span></label>)}</div></fieldset>
        <label className="field"><span>What to find them by</span><textarea name="keywords" rows={3} maxLength={1500} autoCapitalize="none" placeholder="Backpacks, duffels, tents" defaultValue={b?.keywords.join(", ")} /><small className="hint">Best known first, with commas between. &ldquo;Backpacks&rdquo; also finds rucksacks and hiking packs.</small></label>
        <label className="field"><span>A line about them</span><textarea name="blurb" rows={2} maxLength={300} defaultValue={b?.blurb ?? ""} /></label>
        <label className="field"><span>Notes, only you see these</span><textarea name="notes" rows={2} maxLength={1000} defaultValue={b?.notes} /></label>
        <div className="vouch">
          <label className="check"><input type="checkbox" name="confirmed" defaultChecked={Boolean(b?.confirmedAt)} /><span>I checked this discount in my own account{b?.confirmedAt && <span className="muted small"> ({day(b.confirmedAt)})</span>}<br /><span className="muted small">The brand is shown only while this is ticked.</span></span></label>
          <label className="check"><input type="checkbox" name="hidden" defaultChecked={b?.hidden} />Keep it hidden anyway</label>
          {b?.logoUrl && <label className="check"><input type="checkbox" name="byName" /><span>Show its name instead of its logo<br /><span className="muted small">Only if the logo is wrong.</span></span></label>}
        </div>
      </ActionForm>
      {b && (
        <div className="ends">
          {b.confirmedAt && !b.hidden && <Link className="text-btn" href={`/brands/${b.slug}`}>See it in the directory</Link>}
          <ActionForm action={deleteBrand.bind(null, b.id)} submit="Remove" confirm={`Remove ${b.name}? Past requests keep its name.`} buttonClass="text-btn danger-text" className="" />
        </div>
      )}
    </>
  );
}
