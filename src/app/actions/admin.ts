"use server";

import type { Availability, Confidence, OrderStatus, Prisma, ProductStatus, Role, SourceKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import sharp from "sharp";
import { appUrl, createAccessLink, requireAdmin } from "@/lib/auth";
import { searchTextFor, uniqueSlug } from "@/lib/catalog";
import { forProvider, providerFor } from "@/lib/connections";
import { db } from "@/lib/db";
import { emailConfigured, flushEmail, queueEmail, sendSoon } from "@/lib/email";
import { customerInvite, customerRequestAdded, customerRequestDeclined } from "@/lib/email-templates";
import { checked, done, fail, isEmail, text, texts, wholeNumber, type FormState } from "@/lib/forms";
import { applyBrands, applyProducts } from "@/lib/import-apply";
import { parseImport, type Issue, type ProductRow } from "@/lib/import-parse";
import { parseMoney, parsePercent } from "@/lib/money";
import { ORDER_FLOW, STATUS_LABEL } from "@/lib/order-status";
import { addInternalNote, confirmOrder, OrderError, recordPayment, setStatus } from "@/lib/orders";
import { categoriesFor } from "@/lib/retail";
import { findPhotos, syncRetail } from "@/lib/retail-sync";
import { loadSamples, removeSamples } from "@/lib/sample-catalog";
import { PAY_IDS, PAY_LABELS } from "@/lib/settings";
import { brandKey, plural, safeUrl, slugify, throughDay } from "@/lib/text";

/** A message for the form, thrown from anywhere inside an action. */
class Problem extends Error {}

async function run(work: () => Promise<string>): Promise<FormState> {
  await requireAdmin();
  try {
    const message = await work();
    revalidatePath("/", "layout");
    return done(message);
  } catch (error) {
    if (error instanceof Problem || error instanceof OrderError) return fail(error.message);
    if ((error as { code?: string }).code === "P2025") return fail("That's no longer here. Go back and refresh.");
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
  if (cents === null) throw new Problem(`${label}: "${raw}" isn't a price. Try something like 249.95.`);
  return cents;
};
const rate = (form: FormData, key: string, label: string): number | null => {
  const raw = text(form, key, 10);
  if (!raw) return null;
  const bps = parsePercent(raw);
  if (bps === null) throw new Problem(`${label}: "${raw}" isn't a discount. Try something like 40.`);
  return bps;
};
const link = (form: FormData, key: string, label: string): string | null => {
  const raw = text(form, key, 2000);
  if (!raw) return null;
  const url = safeUrl(raw);
  if (!url) throw new Problem(`${label}: that isn't a web address.`);
  return url;
};
const until = (form: FormData, key: string): Date | null => throughDay(text(form, key, 10));
const required = (form: FormData, key: string, label: string, max = 160): string => {
  const v = text(form, key, max);
  if (!v) throw new Problem(`${label} is missing.`);
  return v;
};
const confidence = (yes: boolean): Confidence => (yes ? "CONFIRMED" : "REPORTED");

// ---------------------------------------------------------------- orders

export async function confirmOrderAction(number: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await run(async () => {
    const items = texts(form, "item").map((id) => {
      const quantity = wholeNumber(form, `quantity:${id}`, 1, 99);
      if (!quantity) throw new Problem("Quantities have to be whole numbers from 1 to 99.");
      return { id, buyWith: text(form, `buy:${id}`, 40) || null, quantity, removed: checked(form, `removed:${id}`), finalCents: price(form, `price:${id}`, "Price"), costCents: price(form, `cost:${id}`, "Your cost") };
    });
    const requestPayment = text(form, "then", 10) === "pay";
    await confirmOrder(number, { items, requestPayment, shippingCents: price(form, "shipping", "Shipping") ?? 0, taxCents: price(form, "tax", "Tax") ?? 0, message: text(form, "message", 1000) });
    return requestPayment ? "Confirmed. Your customer has been asked for payment." : "Confirmed. Your customer has been told.";
  });
  sendSoon();
  return result;
}

export async function saveCosts(number: number, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const order = await db.order.findUniqueOrThrow({ where: { number }, select: { items: { select: { id: true } } } });
    await db.$transaction(order.items.map(({ id }) => db.orderItem.update({ where: { id }, data: { costCents: price(form, `cost:${id}`, "Your cost"), ...(form.has(`buy:${id}`) ? { buyWith: text(form, `buy:${id}`, 40) || null } : {}) } })));
    return "Saved.";
  });
}

export async function recordPaymentAction(number: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await run(async () => {
    const cents = price(form, "amount", "Amount");
    if (!cents) throw new Problem("Enter the amount you received.");
    await recordPayment(number, { cents, method: oneOf(form, "method", [...Object.values(PAY_LABELS), "Other"], "Other"), reference: text(form, "reference", 120) });
    return "Payment recorded.";
  });
  sendSoon();
  return result;
}

export async function deletePayment(id: string): Promise<void> {
  await requireAdmin();
  await db.payment.deleteMany({ where: { id: String(id) } });
  revalidatePath("/", "layout");
}

export async function setStatusAction(number: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await run(async () => {
    const status = text(form, "status", 20) as OrderStatus;
    if (!([...ORDER_FLOW, "CANCELED"] as string[]).includes(status)) throw new Problem("Choose a status.");
    const carrier = text(form, "carrier", 60), trackingNumber = text(form, "tracking", 80), url = link(form, "trackingUrl", "Tracking link") ?? "";
    await setStatus(number, status, { note: text(form, "note", 500), notify: checked(form, "notify"), shipment: carrier || trackingNumber || url ? { carrier, trackingNumber, url } : undefined });
    return `Marked ${STATUS_LABEL[status].toLowerCase()}.`;
  });
  sendSoon();
  return result;
}

export async function addNote(number: number, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => { await addInternalNote(number, required(form, "text", "The note", 1000)); return "Note added."; });
}

// -------------------------------------------------------------- products

const list = (raw: string) => [...new Set(raw.split(/[,\n]/).map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 60);

async function brandNamed(tx: Prisma.TransactionClient, name: string): Promise<{ id: string; name: string }> {
  const matchKey = brandKey(name);
  if (!matchKey) throw new Problem("That brand name has no letters or numbers in it.");
  const found = await tx.brand.findUnique({ where: { matchKey } });
  if (found) return found;
  const slug = await uniqueSlug(slugify(name), async (s) => (await tx.brand.count({ where: { slug: s } })) > 0);
  return tx.brand.create({ data: { name, matchKey, slug } });
}

export async function saveProduct(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  let created: string | null = null;
  const result = await run(async () => {
    const name = required(form, "name", "The product's name");
    const brandName = required(form, "brand", "The brand", 80);
    const msrpCents = price(form, "msrp", "Retail price");
    if (!msrpCents) throw new Problem("Retail price is missing.");
    const sourceUrl = link(form, "sourceUrl", "Product link");
    const overrideCents = price(form, "override", "Your set price");
    const status = oneOf(form, "status", ["DRAFT", "ACTIVE", "ARCHIVED"] as const satisfies ProductStatus[], "DRAFT");
    const availability = oneOf(form, "availability", ["UNKNOWN", "AVAILABLE", "UNAVAILABLE"] as const satisfies Availability[], "UNKNOWN");
    const specs = text(form, "specs", 4000).split("\n").flatMap((line) => {
      const at = line.indexOf(":");
      return at > 0 && line.slice(at + 1).trim() ? [{ label: line.slice(0, at).trim().slice(0, 60), value: line.slice(at + 1).trim().slice(0, 300) }] : [];
    });
    const sizes = list(text(form, "sizes", 2000)), colors = list(text(form, "colors", 2000));
    const wanted = (sizes.length ? sizes : [""]).flatMap((size) => (colors.length ? colors : [""]).map((color) => ({ size, color }))).filter((v) => v.size || v.color);
    if (wanted.length > 400) throw new Problem("That's more than 400 size and color combinations.");

    const offers = texts(form, "offer").map((sourceId) => {
      const priceCents = price(form, `offerPrice:${sourceId}`, "Program price"), bps = rate(form, `offerRate:${sourceId}`, "Program discount");
      if (priceCents !== null && priceCents > msrpCents) throw new Problem("A program price is higher than retail. Check both numbers.");
      return { sourceId, priceCents, bps: priceCents === null ? bps : null, excluded: checked(form, `offerExcluded:${sourceId}`), confidence: confidence(checked(form, `offerConfirmed:${sourceId}`)), expiresAt: until(form, `offerUntil:${sourceId}`) };
    });
    if (overrideCents !== null && overrideCents > msrpCents) throw new Problem("Your set price is higher than retail. Check both numbers.");
    const recheck = checked(form, "recheck");
    const imageUrls = texts(form, "image", 2000), imageUrl = link(form, "imageUrl", "Photo link");
    if (imageUrl && !imageUrl.startsWith("https:")) throw new Problem("Photo links have to start with https.");
    const images = [...imageUrls.filter((u) => /^\/(media|sample)\/[\w.-]+$/.test(u) || safeUrl(u)?.startsWith("https:")), ...(imageUrl ? [imageUrl] : [])].slice(0, 12);

    await db.$transaction(async (tx) => {
      const brand = await brandNamed(tx, brandName);
      const categories = await tx.category.findMany({ where: { id: { in: texts(form, "category") } } });
      const before = id ? await tx.product.findUniqueOrThrow({ where: { id }, include: { variants: true, offers: true, images: true } }) : null;
      const now = new Date();
      // "Checked" dates move only when a confirmed price is new or different, or the owner says they looked again.
      const checkedAt = (o: (typeof offers)[number]) => {
        if (o.confidence !== "CONFIRMED" || (o.priceCents === null && o.bps === null)) return null;
        const old = before?.offers.find((x) => x.sourceId === o.sourceId);
        const same = old?.confidence === "CONFIRMED" && old.priceCents === o.priceCents && old.bps === o.bps;
        return same && !recheck ? old.lastVerifiedAt : now;
      };
      const setAt = overrideCents === null ? null : before?.overrideCents === overrideCents && !recheck ? before.lastVerifiedAt : now;
      const verifiedAt = setAt ?? offers.map(checkedAt).filter((d) => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
      const data = {
        name, brandId: brand.id, msrpCents, sourceUrl, overrideCents, overrideNote: text(form, "overrideNote", 200) || null, overrideUntil: overrideCents === null ? null : until(form, "overrideUntil"),
        description: text(form, "description", 4000), specs, status, availability, featured: checked(form, "featured"),
        searchText: searchTextFor({ name, brandName: brand.name, categories: categories.map((c) => c.name), colors }),
        publishedAt: status === "ACTIVE" ? (before?.publishedAt ?? now) : (before?.publishedAt ?? null),
        lastVerifiedAt: verifiedAt,
      };
      const productId = before
        ? (await tx.product.update({ where: { id: before.id }, data })).id
        : (await tx.product.create({ data: { ...data, slug: await uniqueSlug(slugify(`${brand.name} ${name}`), async (s) => (await tx.product.count({ where: { slug: s } })) > 0) } })).id;
      if (!before) created = productId;

      const stock = new Map(before?.variants.map((v) => [`${v.size}\n${v.color}`, v]));
      await tx.variant.deleteMany({ where: { productId } });
      await tx.variant.createMany({
        data: wanted.map((v, sort) => {
          const old = stock.get(`${v.size}\n${v.color}`);
          return { ...v, productId, sort, availability: old ? oneOf(form, `stock:${old.id}`, ["UNKNOWN", "AVAILABLE", "UNAVAILABLE"] as const, old.availability) : availability };
        }),
      });
      await tx.productCategory.deleteMany({ where: { productId } });
      await tx.productCategory.createMany({ data: categories.map((c) => ({ productId, categoryId: c.id })) });
      await tx.productOffer.deleteMany({ where: { productId } });
      await tx.productOffer.createMany({
        data: offers.filter((o) => o.priceCents !== null || o.bps !== null || o.excluded).map((o) => ({ ...o, productId, url: before?.offers.find((x) => x.sourceId === o.sourceId)?.url ?? null, lastVerifiedAt: checkedAt(o) })),
      });
      const alts = new Map(before?.images.map((i) => [i.url, i.alt]));
      await tx.productImage.deleteMany({ where: { productId } });
      await tx.productImage.createMany({ data: images.map((url, sort) => ({ productId, url, alt: alts.get(url) || `${brand.name} ${name}`, sort })) });

      const shelves = texts(form, "collection");
      await tx.collectionProduct.deleteMany({ where: { productId, collectionId: { notIn: shelves } } });
      await tx.collectionProduct.createMany({ data: (await tx.collection.findMany({ where: { id: { in: shelves } }, select: { id: true } })).map((c) => ({ collectionId: c.id, productId, sort: 999 })), skipDuplicates: true });

      // Added because someone asked for it: tell them once it's really in the shop.
      const requestId = text(form, "request", 40);
      if (requestId && status === "ACTIVE") {
        const request = await tx.itemRequest.findFirst({ where: { id: requestId, status: "OPEN" }, include: { user: true } });
        if (request) {
          const { slug } = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { slug: true } });
          await tx.itemRequest.update({ where: { id: requestId }, data: { status: "ADDED", productId } });
          await queueEmail(tx, [customerRequestAdded(request.user, `${brand.name} ${name}`, slug, "", appUrl())]);
        }
      }
    }, { timeout: 20_000 });
    return status === "ACTIVE" ? "Saved, and in the shop." : "Saved.";
  });
  sendSoon();
  if (created) redirect(`/admin/products/${created}?saved=1`);
  return result;
}

export async function deleteProduct(id: string, _: FormState): Promise<FormState> {
  const result = await run(async () => { await db.product.delete({ where: { id } }); return "Deleted."; });
  if (result.done) redirect("/admin/products");
  return result;
}

const PHOTO_TYPES = ["jpeg", "png", "webp", "heif", "avif", "gif"];

/** Takes one photo, turns it upright, strips its metadata (location included) and stores it as WebP. */
export async function uploadPhoto(form: FormData): Promise<{ url?: string; error?: string }> {
  await requireAdmin();
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return { error: "Choose a photo." };
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 60_000_000 });
    const { format } = await image.metadata();
    if (!format || !PHOTO_TYPES.includes(format)) return { error: "That file isn't a photo." };
    const { data, info } = await image.rotate().resize(1600, 2000, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const media = await db.media.create({ data: { mime: "image/webp", bytes: new Uint8Array(data), width: info.width, height: info.height }, select: { id: true } });
    return { url: `/media/${media.id}` };
  } catch {
    return { error: "That photo couldn't be read. Try a JPEG or PNG." };
  }
}

// ----------------------------------------------------- brands and sources

export async function saveBrand(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  let created: string | null = null;
  const result = await run(async () => {
    const name = required(form, "name", "The brand's name", 80);
    const matchKey = brandKey(name);
    const twin = await db.brand.findUnique({ where: { matchKey } });
    if (twin && twin.id !== id) throw new Problem(`That's already on file as ${twin.name}.`);
    const data = { name, matchKey, websiteUrl: link(form, "websiteUrl", "Website"), blurb: text(form, "blurb", 600) || null, featured: checked(form, "featured"), hidden: checked(form, "hidden") };
    const offers = texts(form, "offer").map((sourceId) => {
      const a = rate(form, `min:${sourceId}`, "Discount"), b = rate(form, `max:${sourceId}`, "Highest discount");
      const [minBps, maxBps] = a !== null && b !== null && b < a ? [b, a] : [a ?? b, a === null ? null : b];
      return {
        sourceId, minBps, maxBps: maxBps === minBps ? null : maxBps, listed: checked(form, `listed:${sourceId}`), confidence: confidence(checked(form, `confirmed:${sourceId}`)),
        exclusions: text(form, `exclusions:${sourceId}`, 500) || null, excludedCategories: texts(form, `excluded:${sourceId}`, 80), expiresAt: until(form, `until:${sourceId}`),
      };
    });
    await db.$transaction(async (tx) => {
      const brandId = id
        ? (await tx.brand.update({ where: { id }, data })).id
        : (await tx.brand.create({ data: { ...data, slug: await uniqueSlug(slugify(name), async (s) => (await tx.brand.count({ where: { slug: s } })) > 0) } })).id;
      if (!id) created = brandId;
      for (const { listed, sourceId, ...o } of offers) {
        const where = { brandId_sourceId: { brandId, sourceId } };
        // Kept, turned off, so its terms are there if it comes back.
        if (!listed) { await tx.brandOffer.updateMany({ where: { brandId, sourceId }, data: { active: false } }); continue; }
        const old = await tx.brandOffer.findUnique({ where });
        const same = old?.confidence === "CONFIRMED" && old.minBps === o.minBps && old.maxBps === o.maxBps;
        const terms = { ...o, active: true, lastVerifiedAt: o.confidence !== "CONFIRMED" ? null : same ? old.lastVerifiedAt : new Date() };
        await tx.brandOffer.upsert({ where, create: { brandId, sourceId, ...terms }, update: terms });
      }
      if (id) {
        // Search covers the brand's name, so its products follow a rename.
        const products = await tx.product.findMany({ where: { brandId }, include: { categories: { include: { category: true } }, variants: true } });
        for (const p of products) await tx.product.update({ where: { id: p.id }, data: { searchText: searchTextFor({ name: p.name, brandName: name, categories: p.categories.map((c) => c.category.name), colors: [...new Set(p.variants.map((v) => v.color).filter(Boolean))] }) } });
      }
    }, { timeout: 30_000 });
    return "Saved.";
  });
  if (created) redirect(`/admin/brands/${created}?saved=1`);
  return result;
}

export async function deleteBrand(id: string, _: FormState): Promise<FormState> {
  const result = await run(async () => {
    if (await db.product.count({ where: { brandId: id } })) throw new Problem("This brand still has products. Delete or move them first, or hide the brand instead.");
    await db.brand.delete({ where: { id } });
    return "Deleted.";
  });
  if (result.done) redirect("/admin/brands");
  return result;
}

export async function saveSource(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  let created: string | null = null;
  const result = await run(async () => {
    const name = required(form, "name", "The program's name", 80);
    const isConfirmed = checked(form, "confirmed");
    const count = text(form, "reportedBrandCount", 6);
    const reportedBrandCount = count ? wholeNumber(form, "reportedBrandCount", 0, 99_999) : null;
    if (count && reportedBrandCount === null) throw new Problem("Brands listed has to be a whole number.");
    const data = {
      name, kind: oneOf(form, "kind", ["DIRECTORY", "BRAND", "RETAILER"] as const satisfies SourceKind[], "DIRECTORY"), websiteUrl: link(form, "websiteUrl", "Website"),
      defaultBps: rate(form, "default", "Usual discount"), confidence: confidence(isConfirmed),
      reportedBrandCount, restrictions: text(form, "restrictions", 2000) || null, notes: text(form, "notes", 2000) || null, active: checked(form, "active"), expiresAt: until(form, "until"),
    };
    const old = id ? await db.discountSource.findUniqueOrThrow({ where: { id } }) : null;
    const same = old?.confidence === "CONFIRMED" && old.defaultBps === data.defaultBps && !checked(form, "recheck");
    const lastVerifiedAt = !isConfirmed ? null : same ? old.lastVerifiedAt : new Date();
    if (id) await db.discountSource.update({ where: { id }, data: { ...data, lastVerifiedAt } });
    else created = (await db.discountSource.create({ data: { ...data, lastVerifiedAt, slug: await uniqueSlug(slugify(name), async (s) => (await db.discountSource.count({ where: { slug: s } })) > 0) } })).id;
    return "Saved. Prices in the shop follow right away.";
  });
  if (created) redirect(`/admin/sources/${created}?saved=1`);
  return result;
}

export async function deleteSource(id: string, _: FormState): Promise<FormState> {
  const result = await run(async () => { await db.discountSource.delete({ where: { id } }); return "Deleted."; });
  if (result.done) redirect("/admin/sources");
  return result;
}

// ------------------------------------------- collections and categories

export async function saveCollection(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  let created: string | null = null;
  const result = await run(async () => {
    const title = required(form, "title", "The title", 80);
    const image = text(form, "imageUrl", 200);
    const months = texts(form, "month").map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);
    const data = { title, subtitle: text(form, "subtitle", 200), published: checked(form, "published"), months, sort: wholeNumber(form, "sort", 0, 999) ?? 0, imageUrl: /^\/(photos|media)\/[\w.-]+$/.test(image) ? image : null, imageAlt: text(form, "imageAlt", 200) };
    if (id) await db.collection.update({ where: { id }, data });
    else created = (await db.collection.create({ data: { ...data, slug: await uniqueSlug(slugify(title), async (s) => (await db.collection.count({ where: { slug: s } })) > 0) } })).id;
    const productIds = texts(form, "product");
    const collectionId = id ?? created!;
    await db.$transaction([
      db.collectionProduct.deleteMany({ where: { collectionId } }),
      db.collectionProduct.createMany({ data: productIds.map((productId, sort) => ({ collectionId, productId, sort })), skipDuplicates: true }),
    ]);
    return "Saved.";
  });
  if (created) redirect(`/admin/collections/${created}?saved=1`);
  return result;
}

export async function deleteCollection(id: string, _: FormState): Promise<FormState> {
  const result = await run(async () => { await db.collection.delete({ where: { id } }); return "Deleted."; });
  if (result.done) redirect("/admin/collections");
  return result;
}

export async function saveCategory(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const name = required(form, "name", "The name", 40);
    const kind = oneOf(form, "kind", ["ACTIVITY", "TYPE"] as const, "ACTIVITY");
    // The address stays the same when a category is renamed, so discount exclusions keep matching.
    if (id) await db.category.update({ where: { id }, data: { name } });
    else {
      const slug = slugify(name);
      if (!slug || (await db.category.count({ where: { slug } }))) throw new Problem("There's already a category with that name.");
      await db.category.create({ data: { name, kind, slug, sort: 500 } });
    }
    return "Saved.";
  });
}

export async function deleteCategory(id: string, _: FormState): Promise<FormState> {
  return run(async () => { await db.category.delete({ where: { id } }); return "Deleted."; });
}

// -------------------------------------------------- requests and people

export async function declineRequest(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await run(async () => {
    const reply = text(form, "reply", 1000);
    await db.$transaction(async (tx) => {
      const { count } = await tx.itemRequest.updateMany({ where: { id, status: "OPEN" }, data: { status: "DECLINED", reply } });
      if (!count) throw new Problem("This request has already been answered.");
      const r = await tx.itemRequest.findUniqueOrThrow({ where: { id }, include: { user: true } });
      await queueEmail(tx, [customerRequestDeclined(r.user, r.title, reply, appUrl())]);
    });
    return "Answered.";
  });
  sendSoon();
  return result;
}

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
    if (!checked(form, "send")) return `${name} is in. Send them this link:`;
    await db.$transaction((tx) => queueEmail(tx, [customerInvite(user, url!)]));
    return emailConfigured() ? `Invitation emailed to ${email}. Here's the link too:` : `${name} is in, but email isn't set up yet. Send them this link yourself:`;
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
    if (userId === me.id) throw new Problem("You can't turn off your own access.");
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { disabledAt: on ? null : new Date() } }),
      ...(on ? [] : [db.session.deleteMany({ where: { userId } }), db.accessLink.deleteMany({ where: { userId, usedAt: null } })]),
    ]);
    return on ? "Access is back on." : "Access is off, and they've been signed out everywhere.";
  });
}

// ---------------------------------------------------------------- import

export interface ImportState extends FormState { preview?: { rows: number; sample: string[]; issues: Issue[]; more: number } }

export async function importCatalog(_: ImportState, form: FormData): Promise<ImportState> {
  let preview: ImportState["preview"];
  const result = await run(async () => {
    const file = form.get("file");
    const pasted = form.get("text");
    const content = file instanceof File && file.size ? await file.text() : typeof pasted === "string" ? pasted : "";
    if (!content.trim()) throw new Problem("Choose a file or paste a list.");
    if (content.length > 3_500_000) throw new Problem("That file is too big. Split it in two.");
    const kind = oneOf(form, "kind", ["brands", "products"] as const, "brands");
    const parsed = parseImport(content, kind);
    const sourceId = text(form, "source", 40) || null;
    if (kind === "brands" && !sourceId) throw new Problem("Choose the program these brands come from.");
    const source = sourceId ? await db.discountSource.findUnique({ where: { id: sourceId } }) : null;
    if (sourceId && !source) throw new Problem("Choose the program again.");
    const products = forProvider(providerFor(source?.slug), parsed.products);
    parsed.products = products.rows; parsed.issues.push(...products.issues);
    const rows = parsed[kind].length;
    const publish = checked(form, "publish");
    if (!rows) throw new Problem(parsed.issues[0] ? parsed.issues[0].message : "Nothing to import.");

    if (text(form, "step", 10) !== "import") {
      preview = {
        rows, issues: parsed.issues.slice(0, 30), more: Math.max(0, parsed.issues.length - 30),
        sample: kind === "brands" ? parsed.brands.slice(0, 8).map((b) => `${b.name}${b.minBps ? `, ${b.minBps / 100}%${b.maxBps ? ` to ${b.maxBps / 100}%` : ""}` : ""}`) : parsed.products.slice(0, 8).map((p) => `${p.brand} ${p.name}`),
      };
      return "Nothing has been saved yet.";
    }
    const tally = kind === "brands" ? await applyBrands(parsed.brands, sourceId!) : await applyProducts(parsed.products, sourceId, publish);
    if (source) await touch(source.id);
    await db.importRun.create({ data: { kind, filename: file instanceof File && file.size ? file.name.slice(0, 200) : "Pasted", ...tally, skipped: parsed.issues.length, issues: parsed.issues.slice(0, 200) as unknown as Prisma.InputJsonValue } });
    return `${plural(tally.created, `new ${kind.slice(0, -1)}`)}, ${tally.updated.toLocaleString("en-US")} updated${parsed.issues.length ? `, ${plural(parsed.issues.length, "note")} along the way` : ""}.`;
  });
  return { ...result, preview };
}

// ----------------------------------------------------------- connections

/** Notes that a program's data was brought in or checked just now, by hand. */
const touch = (id: string) => db.discountSource.update({ where: { id }, data: { refreshedAt: new Date() } });

/** Starts one of the known programs. */
export async function setUpConnection(slug: string, _: FormState): Promise<FormState> {
  return run(async () => {
    const p = providerFor(slug);
    if (!p) throw new Problem("That program isn't one PRODEAL knows.");
    await db.discountSource.upsert({ where: { slug }, create: { slug, name: p.name, kind: p.kind, websiteUrl: p.siteUrl }, update: {} });
    return "Set up.";
  });
}

/** Looks at a program's brands in public stores now, instead of waiting for the next round. What doesn't fit in a minute follows by itself. */
export async function refreshRetail(sourceId: string, _: FormState): Promise<FormState> {
  return run(async () => {
    const { checked: seen, added, failed, left } = await syncRetail({ sourceId, forMs: 45_000 });
    // The rest carries on after the answer, as long as one visit allows.
    if (left) after(() => syncRetail({ sourceId, forMs: 170_000 }).then(() => revalidatePath("/", "layout")).catch((error: Error) => console.error("Retail lookup:", error.message)));
    if (!seen && !added && failed) throw new Problem("The store listings can't be reached right now. What's here stays as it was last seen.");
    return `${[seen && `${plural(seen, "item")} checked`, added && `${plural(added, "new item")} added`].filter(Boolean).join(", ") || "Everything was already up to date"}.${left ? ` ${plural(left, "brand")} still to go. They follow by themselves, a few at a time.` : ""}${failed ? " Some lookups didn't answer, so a few items keep their last check." : ""}`;
  });
}

/** Which of a program's brands the owner can buy there, and any discount of its own. */
export async function saveProgramBrands(sourceId: string, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const source = await db.discountSource.findUniqueOrThrow({ where: { id: sourceId }, include: { brandOffers: { include: { brand: { select: { name: true } } } } } });
    const shown = new Set(texts(form, "brand", 60)), on = new Set(texts(form, "on", 60));
    const changes = source.brandOffers.filter((o) => shown.has(o.brandId)).flatMap((o) => {
      const active = on.has(o.brandId), minBps = rate(form, `rate:${o.brandId}`, `${o.brand.name}'s discount`);
      if (active === o.active && minBps === o.minBps) return [];
      return [db.brandOffer.update({ where: { id: o.id }, data: { active, ...(minBps === o.minBps ? {} : { minBps, maxBps: null, confidence: "REPORTED" as const, lastVerifiedAt: null }) } })];
    });
    await db.$transaction(changes);
    return changes.length ? `Saved ${plural(changes.length, "change")}. The shop follows right away.` : "Nothing had changed.";
  });
}

/** One item as the owner copied it from their own account. */
function offerRow(form: FormData, at: number, key: (field: string) => string): ProductRow {
  const name = text(form, key("name"), 160), brand = text(form, key("brand"), 80), of = name ? `${name}: ` : "";
  if (!name) throw new Problem("An item is missing its name.");
  if (!brandKey(brand)) throw new Problem(`${of}the brand is missing.`);
  const msrpCents = price(form, key("msrp"), `${of}retail price`), priceCents = price(form, key("price"), `${of}your price`);
  if (!msrpCents) throw new Problem(`${of}the retail price is missing.`);
  if (priceCents === null) throw new Problem(`${of}your price is missing.`);
  if (priceCents > msrpCents) throw new Problem(`${of}your price is higher than retail. Check both numbers.`);
  return {
    row: at, externalId: null, brand, name, msrpCents, priceCents, bps: null, confirmed: true, url: link(form, key("url"), `${of}link`), offerUrl: null, soldOut: null, until: null,
    images: [], sizes: list(text(form, key("sizes"), 2000)), colors: list(text(form, key("colors"), 2000)), categories: categoriesFor(name), description: "",
  };
}

/** Saves items from a program, then looks for a retail photo of any that have none. */
async function saveOffers(sourceId: string, rows: ProductRow[], publish: boolean) {
  const source = await db.discountSource.findUniqueOrThrow({ where: { id: sourceId } });
  const tally = await applyProducts(forProvider(providerFor(source.slug), rows).rows, sourceId, publish);
  await touch(sourceId);
  after(async () => { if (await findPhotos({ offers: { some: { sourceId } } }).catch(() => 0)) revalidatePath("/", "layout"); });
  return tally;
}

/** One item copied by hand from a program's page. */
export async function addOffer(sourceId: string, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const ends = until(form, "until"), publish = checked(form, "publish");
    if (ends && ends <= new Date()) throw new Problem("That last day has already passed.");
    const { created } = await saveOffers(sourceId, [{ ...offerRow(form, 1, (k) => k), until: ends }], publish);
    return `${created ? "Added" : "Updated"}${publish ? ", and in the shop" : ""}.`;
  });
}

/** Everything the owner kept from a pasted page, after looking it over. */
export async function addOffers(sourceId: string, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const picked = texts(form, "item", 5).filter((n) => /^\d{1,4}$/.test(n)).slice(0, 400);
    if (!picked.length) throw new Problem("Choose at least one item.");
    const rows = new Map<string, ProductRow>();
    for (const n of picked) {
      const row = { ...offerRow(form, Number(n) + 1, (k) => `${k}:${n}`), soldOut: checked(form, `soldOut:${n}`) }, key = `${brandKey(row.brand)}/${row.name.toLowerCase()}`;
      if (rows.has(key)) throw new Problem(`${row.name} is listed twice. Uncheck one, or give them different names.`);
      rows.set(key, row);
    }
    const publish = checked(form, "publish"), { created, updated } = await saveOffers(sourceId, [...rows.values()], publish);
    return `${[created && `${created} added`, updated && `${updated} updated`].filter(Boolean).join(", ")}${publish ? ". They're in the shop." : "."}`;
  });
}

/** The owner looked at one item again: its price, whether it's still there, and when the price ends. */
export async function checkOffer(id: string, _: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const offer = await db.productOffer.findUniqueOrThrow({ where: { id }, include: { product: true } });
    const priceCents = price(form, "price", "Your price"), ends = until(form, "until"), now = new Date(), p = offer.product;
    if (priceCents === null && offer.bps === null) throw new Problem("Your price is missing.");
    if (priceCents !== null && priceCents > p.msrpCents) throw new Problem("Your price is higher than retail. Check both numbers.");
    if (ends && ends <= now) throw new Problem("That last day has already passed. Clear it, or choose a later one.");
    const soldOut = checked(form, "soldOut"), publish = checked(form, "publish") && p.status === "DRAFT";
    await db.$transaction([
      db.productOffer.update({ where: { id }, data: { priceCents, bps: priceCents === null ? offer.bps : null, confidence: "CONFIRMED", lastVerifiedAt: now, expiresAt: ends } }),
      db.product.update({
        where: { id: p.id },
        data: {
          ...(publish ? { status: "ACTIVE" as const, publishedAt: p.publishedAt ?? now } : {}), ...(p.overrideCents === null ? { lastVerifiedAt: now } : {}),
          ...(p.retailIds.length ? {} : soldOut ? { availability: "UNAVAILABLE" as const } : p.availability === "UNAVAILABLE" ? { availability: "UNKNOWN" as const } : {}),
        },
      }),
      db.discountSource.update({ where: { id: offer.sourceId }, data: { refreshedAt: now } }),
    ]);
    return "Checked today.";
  });
}

export async function removeOffer(id: string, _: FormState): Promise<FormState> {
  return run(async () => { await db.productOffer.delete({ where: { id } }); return "Removed. The item itself is still in Products."; });
}

// -------------------------------------------------------------- settings

export async function savePayments(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const rows = PAY_IDS.map((id) => ({ id, handle: text(form, `handle:${id}`, 120), instructions: text(form, `instructions:${id}`, 300), enabled: checked(form, `enabled:${id}`) }));
    const empty = rows.find((r) => r.enabled && !r.handle);
    if (empty) throw new Problem(`Add your ${PAY_LABELS[empty.id]} details, or turn it off.`);
    await db.$transaction(rows.map(({ id, ...data }) => db.paymentMethod.upsert({ where: { id }, create: { id, ...data }, update: data })));
    return "Payment details saved.";
  });
}

export async function saveInbox(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const value = text(form, "ownerEmail", 200).toLowerCase();
    if (value && !isEmail(value)) throw new Problem("Check the email address.");
    if (value) await db.setting.upsert({ where: { key: "ownerEmail" }, create: { key: "ownerEmail", value }, update: { value } });
    else await db.setting.deleteMany({ where: { key: "ownerEmail" } });
    return "Saved.";
  });
}

export async function retryEmail(_: FormState): Promise<FormState> {
  return run(async () => {
    if (!emailConfigured()) throw new Problem("Email isn't connected yet, so nothing can be sent.");
    const { sent, failed } = await flushEmail(true);
    if (failed) throw new Problem(`${sent} sent, ${failed} couldn't be. The reason is shown below.`);
    return sent ? `${plural(sent, "message")} sent.` : "Nothing was waiting.";
  });
}

export async function samples(on: boolean, _: FormState): Promise<FormState> {
  return run(async () => (on ? `${plural(await loadSamples(db), "sample item")} added.` : `${plural(await removeSamples(db), "sample item")} removed.`));
}
