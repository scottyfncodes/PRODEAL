import { PrismaClient } from "@prisma/client";
import { loadSamples, removeSamples } from "../src/lib/sample-catalog";

const db = new PrismaClient();
const remove = process.argv.includes("--remove");
console.log(remove ? `Removed ${await removeSamples(db)} sample items.` : `Loaded ${await loadSamples(db)} sample items.`);
await db.$disconnect();
