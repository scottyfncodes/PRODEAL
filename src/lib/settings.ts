import "server-only";
import { db } from "./db";

const setting = async (key: string): Promise<string> => (await db.setting.findUnique({ where: { key } }))?.value ?? "";

/** Where automatic email about requests goes: the address in Settings, or every administrator. */
export async function ownerInbox(): Promise<string[]> {
  const email = await setting("ownerEmail");
  if (email) return [email];
  return (await db.user.findMany({ where: { role: "ADMIN", disabledAt: null }, orderBy: { createdAt: "asc" }, select: { email: true } })).map((a) => a.email);
}

/** Who a requester writes to from their own phone. */
export async function ownerContact(): Promise<{ name: string; email: string; phone: string }> {
  const [owner, inbox, phone] = await Promise.all([db.user.findFirst({ where: { role: "ADMIN", disabledAt: null }, orderBy: { createdAt: "asc" }, select: { name: true } }), ownerInbox(), setting("ownerPhone")]);
  return { name: owner?.name.split(" ")[0] ?? "the owner", email: inbox[0] ?? "", phone };
}

/** How to pay, in the owner's words. Shown only once a price is agreed to. */
export const payNote = () => setting("payNote");
