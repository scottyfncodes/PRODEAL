import "server-only";
import type { GearStatus, Prisma } from "@prisma/client";
import { appUrl } from "./auth";
import { listed } from "./brands";
import { db } from "./db";
import { queueEmail, type Draft } from "./email";
import * as mail from "./email-templates";
import { STATUS_LABEL } from "./gear-status";
import { estimate, quoteTotal } from "./pricing";
import { ownerInbox, payNote } from "./settings";

/** Requests move only through here: each change, its history and its email are written together or not at all. */

/** Problems a person can act on. Anything else is a bug and is thrown as one. */
export class RequestError extends Error {}

export const requestInclude = {
  user: { select: { id: true, name: true, email: true } },
  events: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.GearRequestInclude;

/** What the person who asked may see. How it's bought and the owner's notes stay behind. */
const theirView = {
  id: true, number: true, brandName: true, product: true, url: true, size: true, color: true, quantity: true, notes: true, retailCents: true, estLowCents: true, estHighCents: true, status: true,
  priceCents: true, shippingCents: true, taxCents: true, totalCents: true, message: true, carrier: true, trackingNumber: true, trackingUrl: true, createdAt: true, updatedAt: true,
  brand: { select: { logoUrl: true } },
} satisfies Prisma.GearRequestSelect;

export const myRequests = (userId: string) => db.gearRequest.findMany({ where: { userId }, orderBy: { number: "desc" }, select: theirView });
export const myRequest = (userId: string, number: number) =>
  db.gearRequest.findFirst({ where: { userId, number }, select: { ...theirView, events: { where: { internal: false }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, text: true, createdAt: true } } } });

/** Requests waiting on the owner: to be priced, paid for or ordered. */
export const NEEDS_OWNER: GearStatus[] = ["REQUESTED", "ACCEPTED", "PAID"];
export const pendingCount = () => db.gearRequest.count({ where: { status: { in: NEEDS_OWNER } } });

export type FullRequest = Prisma.GearRequestGetPayload<{ include: typeof requestInclude }>;
type Tx = Prisma.TransactionClient;

export interface Ask {
  brandId: string | null;
  /** For a brand that isn't in the directory. */
  brandName: string;
  product: string;
  url: string;
  size: string;
  color: string;
  quantity: number;
  retailCents: number | null;
  notes: string;
}

/** Saves a request. The client key makes a double tap, or a retry on a weak signal, harmless. */
export async function submitRequest(userId: string, clientKey: string, ask: Ask): Promise<number> {
  const mine = async () => {
    const found = await db.gearRequest.findUnique({ where: { clientKey }, select: { number: true, userId: true } });
    if (found && found.userId !== userId) throw new RequestError("Please reload the page and try again.");
    return found?.number;
  };
  const already = await mine();
  if (already) return already;
  const brand = ask.brandId ? await db.brand.findFirst({ where: { AND: [listed, { id: ask.brandId }] } }) : null;
  if (ask.brandId && !brand) throw new RequestError("That brand isn’t in the directory any more. Choose another.");
  const guess = estimate(ask.retailCents, brand);
  const inbox = await ownerInbox();
  try {
    return await db.$transaction(async (tx) => {
      const request = await tx.gearRequest.create({
        data: { ...ask, clientKey, userId, brandId: brand?.id ?? null, brandName: brand?.name ?? ask.brandName, estLowCents: guess?.lowCents, estHighCents: guess?.highCents, events: { create: { status: "REQUESTED" } } },
        include: requestInclude,
      });
      await queueEmail(tx, [...inbox.map((to) => mail.ownerNewRequest(to, request, appUrl())), mail.requesterUpdate(request, "", "", inbox[0], appUrl())]);
      return request.number;
    });
  } catch (error) {
    // Two taps raced: the first one won, and its request is the request.
    const won = await mine();
    if (won) return won;
    throw error;
  }
}

async function lock(tx: Tx, number: number): Promise<FullRequest> {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "GearRequest" WHERE "number" = ${number} FOR UPDATE`;
  if (!row) throw new RequestError("That request is no longer here.");
  return tx.gearRequest.findUniqueOrThrow({ where: { id: row.id }, include: requestInclude });
}

/** One change to one request: the new facts, a line of history, and word to whoever is waiting. */
async function change(number: number, work: (r: FullRequest, tx: Tx) => Promise<{ data?: Prisma.GearRequestUpdateInput; events: Prisma.RequestEventCreateWithoutRequestInput[]; note?: string; tell?: "requester" | "owner" }>): Promise<void> {
  const [inbox, pay] = await Promise.all([ownerInbox(), payNote()]);
  await db.$transaction(async (tx) => {
    const before = await lock(tx, number);
    const { data, events, note = "", tell } = await work(before, tx);
    const after = await tx.gearRequest.update({ where: { id: before.id }, data: { ...data, events: { create: events } }, include: requestInclude });
    const drafts: Draft[] =
      tell === "owner" ? [...inbox.map((to) => mail.ownerAnswer(to, after, note, appUrl())), ...(after.status === "ACCEPTED" ? [mail.requesterUpdate(after, "", pay, inbox[0], appUrl())] : [])]
      : tell === "requester" ? [mail.requesterUpdate(after, note, pay, inbox[0], appUrl())]
      : [];
    await queueEmail(tx, drafts);
  });
}

// ----------------------------------------------------- what the owner does

export interface QuoteInput {
  /** A program's id, or null for an ordinary purchase. */
  programId: string | null;
  priceCents: number;
  shippingCents: number;
  taxCents: number;
  message: string;
  /** The owner says it's in stock in this size and color. */
  inStock: boolean;
  /** The owner says the program's rules allow this purchase. */
  eligible: boolean;
}

const SETTLED: GearStatus[] = ["PAID", "ORDERED", "SHIPPED", "COMPLETED"];

/** The confirmed price. A new one, even after a yes, has to be agreed to again. */
export function sendQuote(number: number, q: QuoteInput): Promise<void> {
  return change(number, async (r, tx) => {
    if (SETTLED.includes(r.status)) throw new RequestError("This is already paid for, so its price is fixed.");
    if (!q.inStock) throw new RequestError("Check that it’s in stock before you quote it.");
    if (!q.eligible) throw new RequestError("Check that you’re allowed to buy this for them before you quote it.");
    if (q.priceCents <= 0) throw new RequestError("Enter the price of one.");
    const program = q.programId ? await tx.program.findUnique({ where: { id: q.programId } }) : null;
    if (q.programId && !program) throw new RequestError("Choose how you’ll buy it again.");
    if (program?.policy === "MEMBER_ONLY") throw new RequestError(`${program.name} is only for your own use. Choose another way to buy this, or decline it.`);
    if (program?.policy === "UNREVIEWED") throw new RequestError(`First say whether ${program.name} lets you buy for family, under Programs.`);
    const { priceCents, shippingCents, taxCents, message } = q;
    return {
      data: { priceCents, shippingCents, taxCents, message, totalCents: quoteTotal({ quantity: r.quantity, priceCents, shippingCents, taxCents }), status: "QUOTED", checkedAt: new Date(), programName: program?.name ?? "" },
      events: [
        { status: "QUOTED", text: r.totalCents === null ? "" : "New price" },
        { internal: true, text: program ? `Checked stock, and that ${program.name}’s rules allow it` : "Checked stock. An ordinary purchase, with no program" },
      ],
      note: message,
      tell: "requester",
    };
  });
}

export interface StatusInput { status: GearStatus; note: string; paidVia?: string; tracking?: { carrier: string; trackingNumber: string; trackingUrl: string } }

/** Moves a request to any status. The owner may correct a mistake in either direction, but never past a price that wasn't checked. */
export function setStatus(number: number, { status, note, paidVia, tracking }: StatusInput): Promise<void> {
  return change(number, async (r) => {
    if (status === r.status && !note && !paidVia && !tracking) throw new RequestError(`It’s already ${STATUS_LABEL[status].toLowerCase()}.`);
    if (status !== "REQUESTED" && status !== "DECLINED" && (r.totalCents === null || !r.checkedAt)) throw new RequestError("Quote it first: the price, stock and rules have to be checked.");
    return {
      data: { status, ...(paidVia ? { paidVia } : {}), ...tracking },
      events: [{ status: status === r.status ? null : status, text: note }],
      note,
      tell: "requester",
    };
  });
}

export const addNote = (number: number, text: string): Promise<void> => change(number, async () => ({ events: [{ text, internal: true }] }));

// ------------------------------------------------- what the requester does

const theirs = (r: FullRequest, userId: string) => { if (r.userId !== userId) throw new RequestError("That request is no longer here."); };

/** Yes or no to a quote. The total they saw comes along, so nobody agrees to a price that just changed. */
export function answerQuote(userId: string, number: number, yes: boolean, seenTotal: number, note: string): Promise<void> {
  return change(number, async (r) => {
    theirs(r, userId);
    if (r.status !== "QUOTED") throw new RequestError(`This is already ${STATUS_LABEL[r.status].toLowerCase()}.`);
    if (yes && r.totalCents !== seenTotal) throw new RequestError("The price has just changed. Reload the page to see the new one.");
    return { data: { status: yes ? "ACCEPTED" : "DECLINED" }, events: [{ status: yes ? "ACCEPTED" : "DECLINED", text: note || (yes ? "" : "Passed on the price") }], note, tell: "owner" };
  });
}

export function withdraw(userId: string, number: number): Promise<void> {
  return change(number, async (r) => {
    theirs(r, userId);
    if (r.status !== "REQUESTED") throw new RequestError(`This is already ${STATUS_LABEL[r.status].toLowerCase()}. Send a message to change it.`);
    return { data: { status: "DECLINED" }, events: [{ status: "DECLINED", text: "Taken back" }], tell: "owner" };
  });
}
