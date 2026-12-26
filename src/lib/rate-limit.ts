import "server-only";
import { db } from "./db";

/** Counts attempts in a fixed window. True when this attempt is allowed. */
export async function allow(key: string, limit: number, windowMs: number): Promise<boolean> {
  const cutoff = new Date(Date.now() - windowMs);
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" < ${cutoff} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" < ${cutoff} THEN now() ELSE "RateLimit"."windowStart" END
    RETURNING "count"`;
  return row.count <= limit;
}

export async function clearLimit(key: string): Promise<void> {
  await db.rateLimit.deleteMany({ where: { key } });
}
