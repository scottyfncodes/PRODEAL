import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { providerForUrl } from "@/lib/connections";
import { db } from "@/lib/db";
import { safeUrl } from "@/lib/text";

/** Where a link shared from the owner's phone lands: the item's own check if it's on file, or a form with the link filled in. */
export default async function Add({ searchParams }: PageProps<"/admin/add">) {
  await requireAdmin();
  const q = await searchParams, one = (key: string) => (typeof q[key] === "string" ? q[key] : "");
  // Some apps share the link inside the text.
  const url = safeUrl(one("url") || (/https?:\/\/\S+/.exec(one("text"))?.[0] ?? ""));
  if (!url) redirect("/admin/connections");
  const provider = providerForUrl(url);
  if (!provider) redirect(`/admin/products/new?${new URLSearchParams({ url })}`);
  const known = await db.productOffer.findFirst({ where: { url, source: { slug: provider.slug }, product: { status: { not: "ARCHIVED" } } }, select: { id: true } });
  redirect(`/admin/connections/${provider.slug}?${known ? new URLSearchParams({ item: known.id }) : new URLSearchParams({ url, title: one("title").slice(0, 160) })}${known ? `#${known.id}` : "#add"}`);
}
