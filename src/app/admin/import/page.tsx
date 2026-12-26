import type { Metadata } from "next";
import { ImportForm } from "@/components/admin/ImportForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { day } from "@/lib/text";

export const metadata: Metadata = { title: "Import" };
export const maxDuration = 300;

export default async function Import({ searchParams }: PageProps<"/admin/import">) {
  await requireAdmin();
  const { from, kind } = await searchParams;
  const [sources, runs] = await Promise.all([db.discountSource.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }), db.importRun.findMany({ orderBy: { createdAt: "desc" }, take: 10 })]);
  return (
    <>
      <h1>Import</h1>
      <p className="muted list-note">Bring in a program&rsquo;s brand list, or a sheet of products. Anything already here is updated, never doubled.</p>
      <ImportForm sources={sources} from={sources.find((s) => s.id === from)?.id} start={kind === "products" ? "products" : "brands"} />
      <section className="block invite">
        <h2>Columns it understands</h2>
        <dl className="facts">
          <dt>Brands</dt><dd>brand, website, discount, discount_max, exclusions, confirmed, event_discount, event_until</dd>
          <dt>Products</dt><dd>brand, name, msrp, price, discount, url, images, sizes, colors, categories, description, id, confirmed, giftable, until</dd>
        </dl>
        <p className="muted small">Put a | between several sizes, colors, images or categories. Say yes under confirmed only for prices you&rsquo;ve checked, and under giftable only for items the program marks that way. Dates look like 2027-01-31.</p>
      </section>
      {runs.length > 0 && <section className="block"><h2>Past imports</h2><ul className="rows" role="list">{runs.map((r) => <li className="row" key={r.id}><strong>{r.filename}</strong><span className="muted small">{day(r.createdAt)}: {r.created} new, {r.updated} updated{r.skipped > 0 && `, ${r.skipped} skipped or noted`}</span></li>)}</ul></section>}
    </>
  );
}
