import type { DiscountSource } from "@prisma/client";
import { deleteSource, saveSource } from "@/app/actions/admin";
import { day, lastDay } from "@/lib/text";
import { ActionForm } from "../forms";

const POLICIES = [
  ["UNREVIEWED", "I haven't read the rules yet", "Its discounts show as estimates, and orders that use it can't go ahead."],
  ["ALLOWED", "The rules let me buy for family or as a gift", "Its checked prices can show as confirmed."],
  ["GIFTABLE_ONLY", "Only items it marks as giftable, or a friends and family event", "Everything else from it stays yours alone."],
  ["MEMBER_ONLY", "It's only for my own use", "Its discounts are never offered to anyone."],
] as const;

export function SourceForm({ source: s }: { source?: DiscountSource }) {
  return (
    <>
      <ActionForm action={saveSource.bind(null, s?.id ?? null)} submit={s ? "Save" : "Add program"} busy="Saving">
        <label className="field"><span>Name</span><input name="name" type="text" maxLength={80} required defaultValue={s?.name} /></label>
        <fieldset className="radio-list">
          <legend className="legend">Can you buy for someone else with it?</legend>
          {POLICIES.map(([v, label, note]) => <label className="check" key={v}><input type="radio" name="policy" value={v} defaultChecked={(s?.recipientPolicy ?? "UNREVIEWED") === v} /><span>{label}<br /><span className="muted small">{note}</span></span></label>)}
        </fieldset>
        <div className="row2">
          <label className="field"><span>What it covers</span><select name="kind" defaultValue={s?.kind ?? "DIRECTORY"}><option value="DIRECTORY">Many brands</option><option value="BRAND">One brand</option><option value="RETAILER">A whole store</option></select></label>
          <label className="field"><span>Usual % off</span><input name="default" type="text" inputMode="decimal" placeholder="If it varies, leave empty" defaultValue={s?.defaultBps ? s.defaultBps / 100 : ""} /></label>
        </div>
        <label className="field"><span>Website</span><input name="websiteUrl" type="url" inputMode="url" placeholder="https://" defaultValue={s?.websiteUrl ?? ""} /></label>
        <label className="field"><span>Rules and exclusions</span><textarea name="restrictions" rows={4} maxLength={2000} defaultValue={s?.restrictions ?? ""} /></label>
        <label className="field"><span>Your notes</span><textarea name="notes" rows={3} maxLength={2000} defaultValue={s?.notes ?? ""} /></label>
        <div className="row2">
          <label className="field"><span>Brands it lists</span><input name="reportedBrandCount" type="text" inputMode="numeric" defaultValue={s?.reportedBrandCount ?? ""} /></label>
          <label className="field"><span>Good through</span><input name="until" type="date" defaultValue={lastDay(s?.expiresAt ?? null)} /></label>
        </div>
        <div>
          <label className="check"><input type="checkbox" name="confirmed" defaultChecked={s?.confidence === "CONFIRMED"} />I checked the discount at the source{s?.lastVerifiedAt && <span className="muted small">{day(s.lastVerifiedAt)}</span>}</label>
          <label className="check"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} />Use this program for prices</label>
        </div>
      </ActionForm>
      {s && <div className="ends"><ActionForm action={deleteSource.bind(null, s.id)} submit="Delete" confirm={`Delete ${s.name} and every discount from it? Turning it off keeps them.`} buttonClass="text-btn danger-text" className="" /></div>}
    </>
  );
}
