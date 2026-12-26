import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin/ProductForm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { splitBrand } from "@/lib/listing";
import { moneyInput } from "@/lib/money";
import { safeUrl, titleFromUrl } from "@/lib/text";

export const metadata: Metadata = { title: "Add a product" };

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
  const brands = await db.brand.findMany({ select: { name: true } });
  const { brand, name } = splitBrand(asked?.title || (link ? titleFromUrl(link) : ""), brands.map((b) => b.name));
  return (
    <>
      <Link className="crumb" href={asked ? "/admin/requests" : "/admin/products"}>{asked ? "Requests" : "Products"}</Link>
      <h1>Add a product</h1>
      {asked && <p className="notice price-now">{asked.user.name} asked for this{[asked.size && `size ${asked.size}`, asked.color].filter(Boolean).length ? `: ${[asked.size && `size ${asked.size}`, asked.color].filter(Boolean).join(", ")}` : ""}. They&rsquo;ll be emailed when it&rsquo;s in the shop.</p>}
      <ProductForm prefill={{ request: asked?.id, url: link ?? "", brand, name, msrp: moneyInput(asked?.retailCents), sizes: asked?.size, colors: asked?.color }} />
    </>
  );
}
