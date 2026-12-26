import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { providerFor } from "@/lib/connections";
import { RETAIL_SLUG } from "@/lib/retail";
import { storePage } from "@/lib/retail-sync";

/** Takes the owner to an item's page at the store it's kept current from. Without an answer, to the store's front page. */
export async function GET(_: Request, { params }: RouteContext<"/admin/products/[id]/store">) {
  await requireAdmin();
  redirect((await storePage((await params).id).catch(() => null)) ?? providerFor(RETAIL_SLUG)!.siteUrl);
}
