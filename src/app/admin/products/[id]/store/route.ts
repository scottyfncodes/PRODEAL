import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { NORTH_FACE } from "@/lib/retail";
import { storePage } from "@/lib/retail-sync";

/** Takes the owner to an item's page at the store it's kept current from. Without an answer, to the store's front page. */
export async function GET(_: Request, { params }: RouteContext<"/admin/products/[id]/store">) {
  await requireAdmin();
  const { id } = await params, page = await storePage(id).catch(() => null);
  if (page) redirect(page);
  const p = await db.product.findUnique({ where: { id }, select: { retailStore: true } });
  redirect(`https://www.${p?.retailStore ?? NORTH_FACE.store}/`);
}
