import type { Prisma } from "@prisma/client";
import { deleteCollection, saveCollection } from "@/app/actions/admin";
import { db } from "@/lib/db";
import { ActionForm } from "../forms";
import { PhotoField } from "./PhotoField";
import { ProductPicker } from "./ProductPicker";

type Editing = Prisma.CollectionGetPayload<{ include: { products: { include: { product: { select: { id: true; name: true; brand: { select: { name: true } } } } } } } }>;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function CollectionForm({ collection: c }: { collection?: Editing }) {
  const products = await db.product.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, brand: { select: { name: true } } }, orderBy: [{ brand: { name: "asc" } }, { name: "asc" }], take: 5000 });
  return (
    <>
      <ActionForm action={saveCollection.bind(null, c?.id ?? null)} submit={c ? "Save" : "Add collection"} busy="Saving">
        <label className="field"><span>Title</span><input name="title" type="text" maxLength={80} required defaultValue={c?.title} /></label>
        <label className="field"><span>One line under it</span><input name="subtitle" type="text" maxLength={200} defaultValue={c?.subtitle} /></label>
        <div className="field"><span>Photo</span><PhotoField initial={c?.imageUrl ? [c.imageUrl] : []} name="imageUrl" single /></div>
        <label className="field"><span>What the photo shows</span><input name="imageAlt" type="text" maxLength={200} defaultValue={c?.imageAlt} /><small className="hint">Read aloud to anyone who can&rsquo;t see it.</small></label>
        <fieldset><legend className="legend offer-legend">Months to lead the home page</legend><div className="swatches">{MONTHS.map((m, i) => <label className="pill" key={m}><input type="checkbox" name="month" value={i + 1} defaultChecked={c?.months.includes(i + 1)} /><span>{m}</span></label>)}</div></fieldset>
        <ProductPicker all={products.map((p) => ({ id: p.id, label: `${p.brand.name} ${p.name}` }))} initial={c?.products.map((x) => ({ id: x.product.id, label: `${x.product.brand.name} ${x.product.name}` })) ?? []} />
        <input type="hidden" name="sort" value={c?.sort ?? 50} />
        <label className="check"><input type="checkbox" name="published" defaultChecked={c?.published ?? true} />Show it in the shop</label>
      </ActionForm>
      {c && <div className="ends"><ActionForm action={deleteCollection.bind(null, c.id)} submit="Delete" confirm={`Delete ${c.title}? Its products stay in the shop.`} buttonClass="text-btn danger-text" className="" /></div>}
    </>
  );
}
