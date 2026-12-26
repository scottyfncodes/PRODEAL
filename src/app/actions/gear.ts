"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listed } from "@/lib/brands";
import { db } from "@/lib/db";
import { sendSoon } from "@/lib/email";
import { done, fail, text, wholeNumber, type FormState } from "@/lib/forms";
import { parseMoney } from "@/lib/money";
import { allow } from "@/lib/rate-limit";
import { answerQuote, RequestError, submitRequest, withdraw } from "@/lib/requests";
import { safeUrl } from "@/lib/text";

const MAX_QUANTITY = 20;
const refresh = () => revalidatePath("/", "layout");

export async function setFavorite(brandId: string, on: boolean): Promise<void> {
  const me = await requireUser();
  if (typeof brandId !== "string") return;
  if (!on) await db.favorite.deleteMany({ where: { userId: me.id, brandId } });
  else if (await db.brand.count({ where: { AND: [listed, { id: brandId }] } })) await db.favorite.upsert({ where: { userId_brandId: { userId: me.id, brandId } }, create: { userId: me.id, brandId }, update: {} });
  refresh();
}

export async function sendRequest(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const clientKey = text(form, "key", 60);
  if (!/^[\w-]{16,60}$/.test(clientKey)) return fail("Please reload the page and try again.");
  const choice = text(form, "brand", 40), other = choice === "other";
  const brandName = other ? text(form, "brandName", 80) : "";
  if (!choice || (other && !brandName)) return fail("Say which brand it is.");
  const product = text(form, "product", 160);
  if (!product) return fail("Add the product’s name.");
  const url = safeUrl(text(form, "url", 2000));
  if (!url) return fail("Paste the full link to the product’s page.");
  const quantity = wholeNumber(form, "quantity", 1, MAX_QUANTITY);
  if (!quantity) return fail(`Choose between 1 and ${MAX_QUANTITY}.`);
  const retail = text(form, "retail", 20), retailCents = retail ? parseMoney(retail) : null;
  if (retail && !retailCents) return fail("Enter the listed price as a number, like 249.95.");
  if (!(await allow(`request:${me.id}`, 40, 24 * 60 * 60 * 1000))) return fail("That’s a lot of requests for one day. Try again tomorrow.");
  let number: number;
  try {
    number = await submitRequest(me.id, clientKey, { brandId: other ? null : choice, brandName, product, url, quantity, retailCents, size: text(form, "size", 60), color: text(form, "color", 60), notes: text(form, "notes", 1000) });
  } catch (error) {
    if (error instanceof RequestError) return fail(error.message);
    throw error;
  }
  sendSoon();
  refresh();
  redirect(`/requests/${number}?sent=1`);
}

const act = async (work: () => Promise<void>, message: string): Promise<FormState> => {
  try {
    await work();
  } catch (error) {
    if (error instanceof RequestError) return fail(error.message);
    throw error;
  }
  sendSoon();
  refresh();
  return done(message);
};

/** Yes or no to a quote: the button that was pressed says which. */
export async function answer(number: number, seenTotal: number, _: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  const yes = text(form, "answer", 5) !== "no";
  return act(() => answerQuote(me.id, Number(number), yes, Number(seenTotal), text(form, "note", 500)), yes ? "It’s yours." : "No problem.");
}

export async function takeBack(number: number, _: FormState): Promise<FormState> {
  const me = await requireUser();
  return act(() => withdraw(me.id, Number(number)), "Taken back.");
}
