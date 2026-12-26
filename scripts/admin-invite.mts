// Makes someone an administrator and prints their one-time sign-in link.
//   npm run admin:invite -- you@example.com "Your Name"
import { PrismaClient } from "@prisma/client";
import { hashToken, newToken } from "../src/lib/secrets";

const [email, name = "Admin"] = process.argv.slice(2);
if (!email?.includes("@")) throw new Error('Usage: npm run admin:invite -- you@example.com "Your Name"');
const db = new PrismaClient();
const user = await db.user.upsert({ where: { email: email.toLowerCase() }, create: { email: email.toLowerCase(), name, role: "ADMIN" }, update: { role: "ADMIN", disabledAt: null } });
const token = newToken();
await db.accessLink.deleteMany({ where: { userId: user.id, usedAt: null } });
await db.accessLink.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 14 * 864e5) } });
console.log(`${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/welcome/${token}`);
await db.$disconnect();
