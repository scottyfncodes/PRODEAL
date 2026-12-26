import { db } from "@/lib/db";
import { flushEmail } from "@/lib/email";
import { sameSecret } from "@/lib/secrets";

export const maxDuration = 60;

/** Retries unsent email and clears out expired sessions and links. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("Not found", { status: 404 });
  const now = new Date(), yesterday = new Date(now.getTime() - 864e5);
  const [email] = await Promise.all([
    flushEmail(),
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.accessLink.deleteMany({ where: { expiresAt: { lt: yesterday } } }),
    db.rateLimit.deleteMany({ where: { windowStart: { lt: yesterday } } }),
  ]);
  return Response.json(email);
}
