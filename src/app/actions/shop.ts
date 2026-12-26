"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { appUrl, requireUser } from "@/lib/auth";
import { cards, onSale } from "@/lib/catalog";
import { db } from "@/lib/db";
import { queueEmail, sendSoon } from "@/lib/email";
import { ownerNewRequest } from "@/lib/email-templates";
import { done, fail, text, wholeNumber, type FormState } from "@/lib/forms";
import { parseMoney } from "@/lib/money";
import { customerCancel, customerSentPayment, OrderError, placeOrder } from "@/lib/orders";
import { allow } from "@/lib/rate-limit";
import { ownerInbox, PAY_LABELS } from "@/lib/settings";
import { safeUrl, titleFromUrl } from "@/lib/text";

const MAX_QUANTITY = 20;
const refresh = () => revalidatePath("/", "layout");

export async function addToCart(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const productId = text(form, "productId", 40), size = text(form, "size", 60), color = text(form, "color", 60);
  const quantity = wholeNumber(form, "quantity", 1, MAX_QUANTITY);
  if (!quantity) return fail(`Choose between 1 and ${MAX_QUANTITY}.`);
  const product = await db.product.findFirst({ where: { AND: [onSale, { id: productId }] }, include: { variants: true } });
  if (!product || product.availability === "UNAVAILABLE") return fail("This isn't available right now.");
  if (product.variants.length) {
    if (!size && product.variants.some((v) => v.size)) return fail("Choose a size first.");
    if (!color && product.variants.some((v) => v.color)) return fail("Choose a color first.");
    const variant = product.variants.find((v) => v.size === size && v.color === color);
    if (!variant || variant.availability === "UNAVAILABLE") return fail("That size and color isn't available. Try another.");
  }
  const where = { userId_productId_size_color: { userId: me.id, productId, size: product.variants.length ? size : "", color: product.variants.length ? color : "" } };
  const row = await db.cartItem.upsert({ where, create: { ...where.userId_productId_size_color, quantity }, update: { quantity: { increment: quantity } } });
  if (row.quantity > MAX_QUANTITY) await db.cartItem.update({ where: { id: row.id }, data: { quantity: MAX_QUANTITY } });
  refresh();
  return done("Added to your cart");
}

export async function setQuantity(id: string, quantity: number): Promise<void> {
  const me = await requireUser();
  if (typeof id !== "string" || !Number.isInteger(quantity)) return;
  if (quantity < 1) await db.cartItem.deleteMany({ where: { id, userId: me.id } });
  else await db.cartItem.updateMany({ where: { id, userId: me.id }, data: { quantity: Math.min(quantity, MAX_QUANTITY) } });
  refresh();
}

async function save(userId: string, productId: string): Promise<void> {
  const [card] = await cards({ id: productId });
  if (!card) return;
  await db.wishlistItem.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId, savedCents: card.price.cents, savedConfirmed: card.price.state === "CONFIRMED" },
    update: {},
  });
}

export async function setSaved(productId: string, saved: boolean): Promise<void> {
  const me = await requireUser();
  if (typeof productId !== "string") return;
  if (saved) await save(me.id, productId);
  else await db.wishlistItem.deleteMany({ where: { userId: me.id, productId } });
  refresh();
}

export async function moveToSaved(cartItemId: string): Promise<void> {
  const me = await requireUser();
  const line = await db.cartItem.findFirst({ where: { id: String(cartItemId), userId: me.id } });
  if (!line) return;
  await save(me.id, line.productId);
  await db.cartItem.deleteMany({ where: { id: line.id, userId: me.id } });
  refresh();
}

/** For saved items with nothing to choose. The rest go through their own page. */
export async function moveToCart(productId: string): Promise<void> {
  const me = await requireUser();
  const product = await db.product.findFirst({ where: { AND: [onSale, { id: String(productId), availability: { not: "UNAVAILABLE" } }] }, include: { variants: { where: { availability: { not: "UNAVAILABLE" } } } } });
  if (!product || product.variants.length > 1) return;
  const { size = "", color = "" } = product.variants[0] ?? {};
  const key = { userId: me.id, productId: product.id, size, color };
  await db.$transaction([
    db.cartItem.upsert({ where: { userId_productId_size_color: key }, create: { ...key, quantity: 1 }, update: {} }),
    db.wishlistItem.deleteMany({ where: { userId: me.id, productId: product.id } }),
  ]);
  refresh();
}

export async function setList(id: string, list: string): Promise<void> {
  const me = await requireUser();
  await db.wishlistItem.updateMany({ where: { id: String(id), userId: me.id }, data: { list: String(list).trim().slice(0, 40) } });
  refresh();
}

export async function sendOrder(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const key = text(form, "key", 60);
  if (!/^[\w-]{16,60}$/.test(key)) return fail("Please reload the page and try again.");
  let number: number;
  try {
    number = await placeOrder(me.id, key, text(form, "note", 1000));
  } catch (error) {
    if (error instanceof OrderError) return fail(error.message);
    throw error;
  }
  sendSoon();
  refresh();
  redirect(`/orders/${number}?new=1`);
}

const act = async (work: () => Promise<void>, message: string): Promise<FormState> => {
  try {
    await work();
  } catch (error) {
    if (error instanceof OrderError) return fail(error.message);
    throw error;
  }
  sendSoon();
  refresh();
  return done(message);
};

export async function cancelOrder(number: number, _: FormState): Promise<FormState> {
  const me = await requireUser();
  return act(() => customerCancel(me.id, Number(number)), "Your order was canceled.");
}

export async function sentPayment(number: number, _: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const method = Object.values(PAY_LABELS).find((l) => l === text(form, "method", 20));
  if (!method) return fail("Choose how you paid.");
  return act(() => customerSentPayment(me.id, Number(number), method), "Thank you. You'll hear back once it arrives.");
}

export async function requestItem(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const url = safeUrl(text(form, "url", 2000));
  if (!url) return fail("Paste the full link to the product's page.");
  const retail = text(form, "retail", 20);
  const retailCents = retail ? parseMoney(retail) : null;
  if (retail && retailCents === null) return fail("Enter the retail price as a number, like 249.95.");
  const quantity = wholeNumber(form, "quantity", 1, MAX_QUANTITY);
  if (!quantity) return fail(`Choose between 1 and ${MAX_QUANTITY}.`);
  if (!(await allow(`request:${me.id}`, 30, 24 * 60 * 60 * 1000))) return fail("That's a lot of requests for one day. Try again tomorrow.");
  const data = { url, retailCents, quantity, title: text(form, "title", 160) || titleFromUrl(url), size: text(form, "size", 60), color: text(form, "color", 60), notes: text(form, "notes", 1000) };
  const inbox = await ownerInbox();
  await db.$transaction(async (tx) => {
    await tx.itemRequest.create({ data: { userId: me.id, ...data } });
    await queueEmail(tx, inbox.map((to) => ownerNewRequest(to, me, data, appUrl())));
  });
  sendSoon();
  refresh();
  redirect("/request?sent=1");
}
