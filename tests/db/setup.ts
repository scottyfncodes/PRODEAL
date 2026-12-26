import { db } from "@/lib/db";

if (!/_test(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("These tests erase the database. Point DATABASE_URL at one ending in _test.");

export async function empty() {
  await db.$executeRawUnsafe(`TRUNCATE "User", "Program", "Brand", "Media", "GearRequest", "RateLimit", "Setting", "EmailMessage" RESTART IDENTITY CASCADE`);
}

/** An owner, two people who ask, one program that allows family, and one brand that's live at 40%. */
export async function world() {
  await empty();
  const owner = await db.user.create({ data: { name: "Olive", email: "olive@example.test", role: "ADMIN" } });
  const walt = await db.user.create({ data: { name: "Walt Tester", email: "walt@example.test" } });
  const eve = await db.user.create({ data: { name: "Eve", email: "eve@example.test" } });
  const program = await db.program.create({ data: { name: "Secret Program", policy: "ALLOWED", rules: "Two a year." } });
  const brand = await db.brand.create({ data: { slug: "north-ridge", matchKey: "northridge", name: "North Ridge", minBps: 4000, confirmedAt: new Date(), programId: program.id, notes: "Secret note" } });
  return { owner, walt, eve, program, brand };
}
