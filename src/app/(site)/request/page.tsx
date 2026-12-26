import type { Metadata } from "next";
import { RequestForm } from "@/components/RequestForm";
import { requireUser } from "@/lib/auth";
import { listedBrands } from "@/lib/brands";
import { safeUrl } from "@/lib/text";

export const metadata: Metadata = { title: "Request gear" };

export default async function Request({ searchParams }: PageProps<"/request">) {
  await requireUser();
  const [params, brands] = await Promise.all([searchParams, listedBrands()]);
  const said = (key: string) => (typeof params[key] === "string" ? params[key].trim().slice(0, 2000) : "");
  // A page shared from the phone puts its link in "url" or somewhere in "text".
  const url = safeUrl(said("url")) ?? safeUrl(/https?:\/\/\S+/.exec(said("text"))?.[0] ?? "") ?? "";
  return (
    <div className="wrap page narrow">
      <div className="page-head"><h1>Request gear</h1><p className="muted">One product at a time. Nothing is owed until you say yes to a price.</p></div>
      <RequestForm clientKey={crypto.randomUUID()} brands={brands.map(({ id, name, websiteUrl, minBps, maxBps }) => ({ id, name, websiteUrl, minBps, maxBps }))} brand={brands.find((b) => b.slug === said("brand"))?.name ?? ""} url={url} product={said("title").slice(0, 160)} />
    </div>
  );
}
