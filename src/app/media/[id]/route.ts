import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

/** Uploaded product photos, for signed-in people only. An id's bytes never change. */
export async function GET(_: Request, { params }: RouteContext<"/media/[id]">) {
  if (!(await currentUser())) return new Response("Not found", { status: 404 });
  const media = await db.media.findUnique({ where: { id: (await params).id } });
  if (!media) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(media.bytes), { headers: { "content-type": media.mime, "cache-control": "private, max-age=31536000, immutable" } });
}
