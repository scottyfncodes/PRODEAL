"use server";

import type { GearStatus, RecipientPolicy, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createAccessLink, requireAdmin } from "@/lib/auth";
import { CATEGORIES } from "@/lib/categories";
import { db } from "@/lib/db";
import { emailConfigured, flushEmail, queueEmail, sendSoon } from "@/lib/email";
import { requesterInvite } from "@/lib/email-templates";
import { checked, done, fail, isEmail, text, texts, type FormState } from "@/lib/forms";
import { STATUSES } from "@/lib/gear-status";
import { findLogo, toLogo } from "@/lib/logo";
import { BY_NAME, collectLogos, dropLogo, keepLogo, type LogoResult } from "@/lib/logos";
import { parseMoney, parsePercent } from "@/lib/money";
import { addNote, RequestError, sendQuote, setStatus } from "@/lib/requests";
import { brandKey, hostOf, plural, safeUrl, slugify } from "@/lib/text";

/** A message for the form, thrown from anywhere inside an action. */
class Problem extends Error {}

async function run(work: () => Promise<string>): Promise<FormState> {
  await requireAdmin();
  try {
    const message = await work();
    revalidatePath("/", "layout");
    return done(message);
  } catch (error) {
    if (error instanceof Problem || error instanceof RequestError) return fail(error.message);
    if ((error as { code?: string }).code === "P2025") return fail("That’s no longer here. Go back and refresh.");
    throw error;
  }
}

const oneOf = <T extends string>(form: FormData, key: string, allowed: readonly T[], fallback: T): T => {
  const v = text(form, key, 40);
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
};
/** Empty is null. Anything else has to be a price. */
const price = (form: FormData, key: string, label: string): number | null => {
  const raw = text(form, key, 20);
  if (!raw) return null;
  const cents = parseMoney(raw);
  if (cents === null) throw new Problem(`${label}: "${raw}" isn’t a price. Try something like 249.95.`);
  return cents;
};
const rate = (form: FormData, key: string, label: string): number | null => {
  const raw = text(form, key, 10);
  if (!raw) return null;
  const bps = parsePercent(raw);
  if (bps === null) throw new Problem(`${label}: "${raw}" isn’t a discount. Try something like 40.`);
  return bps;
};
const link = (form: FormData, key: string, label: string): string | null => {
  const raw = text(form, key, 2000);
  if (!raw) return null;
  const url = safeUrl(raw);
  if (!url) throw new Problem(`${label}: that isn’t a web address.`);
  return url;
};
const required = (form: FormData, key: string, label: string, max = 160): string => {
  const v = text(form, key, max);
  if (!v) throw new Problem(`${label} is missing.`);
  return v;
};

// -------------------------------------------------------------- requests

export async function quote(number: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await run(async () => {
    const priceCents = price(form, "price", "Price");
    if (!priceCents) throw new Problem("Enter the price of one.");
    const how = text(form, "program", 40);
    if (!how) throw new Problem("Choose how you’ll buy it.");
    await sendQuote(Number(number), {
      programId: how === "none" ? null : how, priceCents, shippingCents: price(form, "shipping", "Shipping") ?? 0, taxCents: price(form, "tax", "Tax") ?? 0,
      message: text(form, "message", 1000), inStock: checked(form, "inStock"), eligible: checked(form, "eligible"),
    });
    return "Quoted.";
  });
  sendSoon();
  if (result.done) redirect(`/admin/requests/${Number(number)}?now=QUOTED`);
  return result;
}

export async function moveRequest(number: number, _: FormState, form: FormData): Promise<FormState> {
  const status = STATUSES.find((s) => s === text(form, "status", 20));
  const result = await run(async () => {
    if (!status) throw new Problem("Choose a status.");
    const shipping: GearStatus[] = ["SHIPPED", "COMPLETED"];
    await setStatus(Number(number), {
      status, note: text(form, "note", 1000), paidVia: status === "PAID" ? text(form, "paidVia", 120) : undefined,
      tracking: shipping.includes(status) && form.has("trackingNumber") ? { carrier: text(form, "carrier", 60), trackingNumber: text(form, "trackingNumber", 120), trackingUrl: link(form, "trackingUrl", "Tracking link") ?? "" } : undefined,
    });
    return "Saved.";
  });
  sendSoon();
  // Back to the top, where the message to send is waiting.
  if (result.done) redirect(`/admin/requests/${Number(number)}?now=${status}`);
  return result;
}

export async function noteToSelf(number: number, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => { await addNote(Number(number), required(form, "note", "A note", 1000)); return "Noted."; });
}

// ---------------------------------------------------------------- brands

/** The usual discount, or a range. Typed in either order. */
function discount(form: FormData): { minBps: number | null; maxBps: number | null } {
  const a = rate(form, "min", "Discount"), b = rate(form, "max", "Highest discount");
  if (a === null || b === null || a === b) return { minBps: a ?? b, maxBps: null };
  return { minBps: Math.min(a, b), maxBps: Math.max(a, b) };
}

/** Nothing goes live on an assumption: the program's rules have to have been read, and allow this. */
async function mayConfirm(programId: string | null): Promise<void> {
  const program = programId ? await db.program.findUnique({ where: { id: programId } }) : null;
  if (program?.policy === "UNREVIEWED") throw new Problem(`First say whether ${program.name} lets you buy for family, under Programs.`);
  if (program?.policy === "MEMBER_ONLY") throw new Problem(`${program.name} is only for your own use, so its brands can’t be listed.`);
}

export async function saveBrand(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  let created: string | null = null;
  const result = await run(async () => {
    const name = required(form, "name", "The brand’s name", 80), matchKey = brandKey(name);
    if (!matchKey) throw new Problem("Use letters or numbers in the name.");
    const twin = await db.brand.findUnique({ where: { matchKey } });
    if (twin && twin.id !== id) throw new Problem(`That’s already on file as ${twin.name}.`);
    const programId = text(form, "program", 40) || null, deal = discount(form), confirmed = checked(form, "confirmed");
    if (confirmed) await mayConfirm(programId);
    const old = id ? await db.brand.findUniqueOrThrow({ where: { id } }) : null;
    // The date stays when nothing it vouches for has changed.
    const same = old?.confirmedAt && old.minBps === deal.minBps && old.maxBps === deal.maxBps && old.programId === programId;
    const logo = text(form, "logoUrl", 60);
    const picked = texts(form, "category", 30);
    const data = {
      name, matchKey, ...deal, programId, websiteUrl: link(form, "websiteUrl", "Website"), logoUrl: /^\/media\/[a-z0-9]+$/.test(logo) ? logo : old && old.logoUrl !== null ? BY_NAME : null,
      blurb: text(form, "blurb", 300) || null, categories: CATEGORIES.map((c) => c.slug).filter((s) => picked.includes(s)), exclusions: text(form, "exclusions", 600), restrictions: text(form, "restrictions", 600),
      notes: text(form, "notes", 1000), hidden: checked(form, "hidden"), confirmedAt: !confirmed ? null : same ? old.confirmedAt : new Date(),
    };
    if (id) {
      await db.brand.update({ where: { id }, data });
      if (old?.logoUrl !== data.logoUrl) await dropLogo(old?.logoUrl);
    } else {
      let slug = slugify(name);
      for (let n = 2; await db.brand.count({ where: { slug } }); n++) slug = `${slugify(name)}-${n}`;
      created = (await db.brand.create({ data: { ...data, slug } })).id;
    }
    // A new brand, or a new address: its logo turns up on its own.
    const look = created ?? (data.websiteUrl !== old?.websiteUrl ? id : null);
    if (look && data.logoUrl === null) after(() => collectLogos([look]).catch((error) => console.error("Logo search failed.", error)));
    return confirmed && !data.hidden ? "Saved, and live in the directory." : "Saved. It isn’t in the directory.";
  });
  if (created) redirect(`/admin/brands/${created}?saved=1`);
  return result;
}

export interface Confirmed { id: string; min: string; max: string }

/**
 * The owner has just checked these in their own account. A discount counts only if it was typed here;
 * without one the brand is "price on request". `through` moves them all to another program first.
 */
export async function confirmBrands(rows: Confirmed[], through: string | null): Promise<FormState> {
  return run(async () => {
    const picked = new Map((Array.isArray(rows) ? rows.slice(0, 500) : []).map((r) => [String(r.id), r]));
    if (!picked.size) throw new Problem("Tick the brands you can buy.");
    const brands = await db.brand.findMany({ where: { id: { in: [...picked.keys()] } }, select: { id: true, name: true, programId: true } });
    const programOf = (own: string | null) => (through === null ? own : through === "none" ? null : String(through));
    for (const program of new Set(brands.map((b) => programOf(b.programId)))) await mayConfirm(program);
    const now = new Date();
    await db.$transaction(brands.map((b) => {
      const { min, max } = picked.get(b.id)!, form = new FormData();
      form.set("min", String(min ?? "")); form.set("max", String(max ?? ""));
      let deal;
      try { deal = discount(form); } catch (error) { throw error instanceof Problem ? new Problem(`${b.name}. ${error.message}`) : error; }
      return db.brand.update({ where: { id: b.id }, data: { ...deal, programId: programOf(b.programId), confirmedAt: now } });
    }));
    return `${plural(brands.length, "brand")} ${brands.length === 1 ? "is" : "are"} in the directory.`;
  });
}

export async function deleteBrand(id: string, _: FormState): Promise<FormState> {
  const result = await run(async () => {
    const { logoUrl } = await db.brand.delete({ where: { id } });
    await dropLogo(logoUrl);
    return "Removed.";
  });
  if (result.done) redirect("/admin/brands");
  return result;
}

export async function uploadLogo(form: FormData): Promise<{ url?: string; error?: string }> {
  await requireAdmin();
  const file = form.get("logo");
  if (!(file instanceof File) || !file.size) return { error: "Choose a picture of the logo." };
  try {
    const logo = await toLogo(Buffer.from(await file.arrayBuffer()));
    return logo ? { url: await keepLogo(logo) } : { error: "That picture is too small, or isn’t a picture. Try a larger PNG or JPEG." };
  } catch {
    return { error: "That file couldn’t be read. Try a PNG or JPEG." };
  }
}

export async function logoFromSite(site: string, name: string): Promise<{ url?: string; error?: string }> {
  await requireAdmin();
  const url = safeUrl(String(site));
  if (!url) return { error: "Add the brand’s website first." };
  if (!brandKey(String(name))) return { error: "Add the brand’s name first." };
  const logo = await findLogo(url, String(name).slice(0, 80));
  if (typeof logo !== "string") return { url: await keepLogo(logo) };
  const host = hostOf(url);
  return { error: { away: `${host} didn’t answer. Check the address, or add a picture here.`, other: `${host} doesn’t seem to be this brand’s site. Check the address.`, none: `Couldn’t find one on ${host}. Save it from the site and add it here.` }[logo] };
}

/** Looks for a few brands' logos at once. The page asks again with the next few until every brand has been tried. */
export async function findLogos(ids: string[]): Promise<LogoResult[]> {
  await requireAdmin();
  return Array.isArray(ids) ? collectLogos(ids.slice(0, 8).map(String)) : [];
}

/** The name in type instead of the logo that was found. */
export async function nameInstead(id: string): Promise<void> {
  await requireAdmin();
  const brand = await db.brand.findUnique({ where: { id: String(id) }, select: { logoUrl: true } });
  if (!brand?.logoUrl) return;
  await db.brand.update({ where: { id: String(id) }, data: { logoUrl: BY_NAME } });
  await dropLogo(brand.logoUrl);
}

// -------------------------------------------------------------- programs

const POLICIES = ["UNREVIEWED", "ALLOWED", "GIFTABLE_ONLY", "MEMBER_ONLY"] as const satisfies RecipientPolicy[];

export async function saveProgram(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const name = required(form, "name", "The program’s name", 80);
    const twin = await db.program.findUnique({ where: { name } });
    if (twin && twin.id !== id) throw new Problem(`${name} is already here.`);
    const data = { name, websiteUrl: link(form, "websiteUrl", "Website"), policy: oneOf(form, "policy", POLICIES, "UNREVIEWED"), rules: text(form, "rules", 1500), notes: text(form, "notes", 1000) };
    if (id) await db.program.update({ where: { id }, data });
    else await db.program.create({ data });
    return "Saved.";
  });
}

/** The one question that decides whether a program's brands can be listed at all. */
export async function answerProgram(id: string, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const policy = oneOf(form, "policy", POLICIES, "UNREVIEWED");
    if (policy === "UNREVIEWED") throw new Problem("Choose an answer.");
    await db.program.update({ where: { id }, data: { policy } });
    return "Saved.";
  });
}

export async function deleteProgram(id: string, _: FormState): Promise<FormState> {
  return run(async () => {
    const brands = await db.brand.count({ where: { programId: id } });
    if (brands) throw new Problem(`${plural(brands, "brand")} still use it. Move them to another program first.`);
    await db.program.delete({ where: { id } });
    return "Removed.";
  });
}

// ---------------------------------------------------------------- people

export interface InviteState extends FormState { link?: string }

export async function invite(_: InviteState, form: FormData): Promise<InviteState> {
  let url: string | undefined;
  const result = await run(async () => {
    const name = required(form, "name", "A name", 80);
    const email = text(form, "email", 200).toLowerCase();
    if (!isEmail(email)) throw new Problem("Check the email address.");
    if (await db.user.count({ where: { email } })) throw new Problem("That person already has an account. Use New link beside their name.");
    const role = oneOf(form, "role", ["CUSTOMER", "ADMIN"] as const satisfies Role[], "CUSTOMER");
    const user = await db.user.create({ data: { name, email, role } });
    url = await createAccessLink(user.id);
    if (!emailConfigured() || !checked(form, "send")) return `${name} is in. Send them this link:`;
    await db.$transaction((tx) => queueEmail(tx, [requesterInvite(user, url!)]));
    return `Invitation emailed to ${email}. Here’s the link too:`;
  });
  sendSoon();
  return { ...result, link: url };
}

export async function newLink(userId: string, _: InviteState): Promise<InviteState> {
  let url: string | undefined;
  const result = await run(async () => {
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.disabledAt) throw new Problem("Turn their access back on first.");
    url = await createAccessLink(user.id);
    return `A link for ${user.name}. It works once, for 14 days.`;
  });
  return { ...result, link: url };
}

export async function setAccess(userId: string, on: boolean, _: FormState): Promise<FormState> {
  const me = await requireAdmin();
  return run(async () => {
    if (userId === me.id) throw new Problem("You can’t turn off your own access.");
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { disabledAt: on ? null : new Date() } }),
      ...(on ? [] : [db.session.deleteMany({ where: { userId } }), db.accessLink.deleteMany({ where: { userId, usedAt: null } })]),
    ]);
    return on ? "Access is back on." : "Access is off, and they’ve been signed out everywhere.";
  });
}

// -------------------------------------------------------------- settings

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const ownerEmail = text(form, "ownerEmail", 200).toLowerCase(), ownerPhone = text(form, "ownerPhone", 30);
    if (ownerEmail && !isEmail(ownerEmail)) throw new Problem("Check the email address.");
    if (ownerPhone && !/^\+?[\d\s().-]{7,}$/.test(ownerPhone)) throw new Problem("Check the phone number.");
    const values = { ownerEmail, ownerPhone, payNote: text(form, "payNote", 1000) };
    await db.$transaction(Object.entries(values).map(([key, value]) => db.setting.upsert({ where: { key }, create: { key, value }, update: { value } })));
    return "Saved.";
  });
}

export async function retryEmail(_: FormState): Promise<FormState> {
  return run(async () => {
    if (!emailConfigured()) throw new Problem("Email isn’t connected yet, so nothing can be sent.");
    const { sent, failed } = await flushEmail(true);
    if (failed) throw new Problem(`${sent} sent, ${failed} couldn’t be. The reason is shown below.`);
    return sent ? `${plural(sent, "message")} sent.` : "Nothing was waiting.";
  });
}
