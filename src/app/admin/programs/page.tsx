import type { Metadata } from "next";
import type { Program } from "@prisma/client";
import { deleteProgram, saveProgram } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { POLICY_LABEL, POLICY_SHORT } from "@/lib/brands";
import { db } from "@/lib/db";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Programs" };

const Fields = ({ p }: { p?: Program }) => (
  <ActionForm action={saveProgram.bind(null, p?.id ?? null)} submit={p ? "Save" : "Add program"} busy="Saving" resetOnDone={!p}>
    <fieldset><legend className="legend">Does it let you buy for family?</legend><div className="radio-list">{Object.entries(POLICY_LABEL).map(([v, label]) => <label className="check" key={v}><input type="radio" name="policy" value={v} defaultChecked={(p?.policy ?? "UNREVIEWED") === v} />{label}</label>)}</div></fieldset>
    <label className="field"><span>Its rules, shown beside every quote</span><textarea name="rules" rows={3} maxLength={1500} defaultValue={p?.rules} /></label>
    <label className="field"><span>Name</span><input name="name" type="text" maxLength={80} required defaultValue={p?.name} /></label>
    <label className="field"><span>Website</span><input name="websiteUrl" type="text" inputMode="url" autoCapitalize="none" placeholder="https://" defaultValue={p?.websiteUrl ?? ""} /></label>
    <label className="field"><span>Notes</span><textarea name="notes" rows={2} maxLength={1000} defaultValue={p?.notes} /></label>
  </ActionForm>
);

export default async function Programs() {
  await requireAdmin();
  const programs = await db.program.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { brands: true } } } });
  return (
    <>
      <h1>Programs</h1>
      <p className="muted intro">Where your discounts come from. Read each one&rsquo;s rules, then say whether you may buy for family. Nobody else ever sees this page or these names.</p>
      <div>
        {programs.map((p) => (
          <details className="fold" key={p.id}>
            <summary>{p.name}<small className={p.policy === "UNREVIEWED" ? "gone" : undefined}>{POLICY_SHORT[p.policy]}<br />{plural(p._count.brands, "brand")}</small></summary>
            <div>
              <Fields p={p} />
              {p._count.brands === 0 && <ActionForm action={deleteProgram.bind(null, p.id)} submit="Remove" confirm={`Remove ${p.name}?`} buttonClass="text-btn danger-text" className="" />}
            </div>
          </details>
        ))}
        <details className="fold"><summary>Add a program</summary><div><Fields /></div></details>
      </div>
    </>
  );
}
