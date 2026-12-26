import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin/ProductForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { moneyInput } from "@/lib/money";
import { brandKey, safeUrl, titleFromUrl } from "@/lib/text";

export const metadata: Metadata = { title: "Add a product" };

/** "The North Face Mens 1996 Jacket" split into a brand on file and the rest, when one matches. */
async function splitTitle(title: string): Promise<{ brand: string; name: string }> {
  const words = title.split(/\s+/);
  const starts = words.slice(0, 4).map((_, i) => ({ key: brandKey(words.slice(0, i + 1).join(" ")), length: i + 1 }));
  const known = await db.brand.findMany({ where: { matchKey: { in: starts.map((s) => s.key).filter(Boolean) } } });
  const best = starts.reverse().map((s) => ({ s, b: known.find((k) => k.matchKey === s.key) })).find((x) => x.b);
  return best ? { brand: best.b!.name, name: words.slice(best.s.length).join(" ") } : { brand: "", name: title };
}

export default async function NewProduct({ searchParams }: PageProps<"/admin/products/new">) {
  await requireAdmin();
  const { request, url } = await searchParams;
  const asked = typeof request === "string" ? await db.itemRequest.findUnique({ where: { id: request }, include: { user: { select: { name: true } } } }) : null;
  const link = asked?.url ?? (typeof url === "string" ? safeUrl(url) : null);

  if (!link && url === undefined) {
    return (
      <>
        <Link className="crumb" href="/admin/products">Products</Link>
        <h1>Add a product</h1>
        <form className="form" action="/admin/products/new">
          <label className="field"><span>Link to the product</span><input name="url" type="url" inputMode="url" placeholder="Paste it here" autoFocus /></label>
          <p className="muted small">The name is read from the link&rsquo;s own words. You fill in the price, since that&rsquo;s the part worth getting right.</p>
          <div className="form-foot"><button className="btn">Continue</button><Link className="text-btn" href="/admin/products/new?url=">Start without a link</Link></div>
        </form>
      </>
    );
  }
  const { brand, name } = await splitTitle(asked?.title || (link ? titleFromUrl(link) : ""));
  return (
    <>
      <Link className="crumb" href={asked ? "/admin/requests" : "/admin/products"}>{asked ? "Requests" : "Products"}</Link>
      <h1>Add a product</h1>
      {asked && <p className="notice price-now">{asked.user.name} asked for this{[asked.size && `size ${asked.size}`, asked.color].filter(Boolean).length ? `: ${[asked.size && `size ${asked.size}`, asked.color].filter(Boolean).join(", ")}` : ""}. They&rsquo;ll be emailed when it&rsquo;s in the shop.</p>}
      <ProductForm prefill={{ request: asked?.id, url: link ?? "", brand, name, msrp: moneyInput(asked?.retailCents), sizes: asked?.size, colors: asked?.color }} />
    </>
  );
}
