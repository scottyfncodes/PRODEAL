import { db } from "@/lib/db";
import { flushEmail } from "@/lib/email";
import { collectMissingLogos } from "@/lib/logos";
import { sameSecret } from "@/lib/secrets";

export const maxDuration = 300;

/** The day's housekeeping: retries unsent email, clears out expired sessions and links, looks for missing logos. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("Not found", { status: 404 });
  const now = new Date(), yesterday = new Date(now.getTime() - 864e5);
  const [email, logos] = await Promise.all([
    flushEmail(),
    collectMissingLogos(200_000),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.accessLink.deleteMany({ where: { expiresAt: { lt: yesterday } } }),
    db.rateLimit.deleteMany({ where: { windowStart: { lt: yesterday } } }),
  ]);
  return Response.json({ email, logos });
}
