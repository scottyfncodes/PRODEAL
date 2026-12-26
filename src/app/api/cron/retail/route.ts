import { revalidatePath } from "next/cache";
import { syncRetail } from "@/lib/retail-sync";
import { sameSecret } from "@/lib/secrets";

export const maxDuration = 300;

/** The daily look at everything kept current from a public store. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("Not found", { status: 404 });
  const result = await syncRetail();
  revalidatePath("/", "layout");
  return Response.json(result);
}
