import { db } from "@/lib/db";

if (!/_test(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("These tests erase the database. Point DATABASE_URL at one ending in _test.");

export async function empty() {
  await db.$executeRawUnsafe(`TRUNCATE "User", "DiscountSource", "Brand", "Product", "Collection", "Media", "Order", "RateLimit", "PaymentMethod", "Setting", "EmailMessage", "ImportRun" RESTART IDENTITY CASCADE`);
}

/** An owner, two customers, one confirmed product at 120 of 200 and one with no price. */
export async function world() {
  await empty();
  const owner = await db.user.create({ data: { name: "Olive", email: "olive@example.test", role: "ADMIN" } });
  const walt = await db.user.create({ data: { name: "Walt", email: "walt@example.test" } });
  const eve = await db.user.create({ data: { name: "Eve", email: "eve@example.test" } });
  const source = await db.discountSource.create({ data: { slug: "p", name: "Secret Program", kind: "DIRECTORY", recipientPolicy: "ALLOWED", confidence: "CONFIRMED" } });
  const brand = await db.brand.create({ data: { slug: "b", matchKey: "b", name: "Brand" } });
  const coat = await db.product.create({ data: { slug: "coat", name: "Coat", brandId: brand.id, msrpCents: 20000, status: "ACTIVE", searchText: "brand coat", offers: { create: { sourceId: source.id, priceCents: 12000, confidence: "CONFIRMED" } }, variants: { create: [{ size: "M" }, { size: "L", availability: "UNAVAILABLE" }] } } });
  const cup = await db.product.create({ data: { slug: "cup", name: "Cup", brandId: brand.id, msrpCents: 3000, status: "ACTIVE", searchText: "brand cup" } });
  return { owner, walt, eve, source, brand, coat, cup };
}
