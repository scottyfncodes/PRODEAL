import type { Metadata } from "next";
import { deleteCategory, saveCategory } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { plural } from "@/lib/text";

export const metadata: Metadata = { title: "Categories" };

export default async function Categories() {
  await requireAdmin();
  const rows = await db.category.findMany({ include: { _count: { select: { products: true } } }, orderBy: [{ kind: "asc" }, { sort: "asc" }, { name: "asc" }] });
  return (
    <>
      <h1>Categories</h1>
      {(["ACTIVITY", "TYPE"] as const).map((kind) => (
        <section className="block" key={kind}>
          <h2>{kind === "ACTIVITY" ? "Activities" : "Types"}</h2>
          <div>
            {rows.filter((c) => c.kind === kind).map((c) => (
              <details className="fold" key={c.id}><summary>{c.name}<small>{plural(c._count.products, "product")}</small></summary><div>
                <ActionForm action={saveCategory.bind(null, c.id)} submit="Rename" buttonClass="btn quiet small"><label className="field"><span>Name</span><input name="name" type="text" maxLength={40} required defaultValue={c.name} /></label></ActionForm>
                <ActionForm action={deleteCategory.bind(null, c.id)} submit="Delete" confirm={`Delete ${c.name}? Its products stay in the shop.`} buttonClass="text-btn danger-text" className="" />
              </div></details>
            ))}
          </div>
        </section>
      ))}
      <section className="block"><h2>Add one</h2>
        <ActionForm action={saveCategory.bind(null, null)} submit="Add category" resetOnDone>
          <div className="row2"><label className="field"><span>Name</span><input name="name" type="text" maxLength={40} required /></label><label className="field"><span>Kind</span><select name="kind"><option value="ACTIVITY">Activity</option><option value="TYPE">Type</option></select></label></div>
        </ActionForm>
      </section>
    </>
  );
}
