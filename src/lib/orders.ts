import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { appUrl } from "./auth";
import { cartOf } from "./catalog";
import { db } from "./db";
import { queueEmail, type Draft } from "./email";
import * as mail from "./email-templates";
import { STATUS_LABEL } from "./order-status";
import { priceOf, pricingInclude } from "./catalog";
import { giftBasis, totals } from "./pricing";
import { ownerInbox, payMethods } from "./settings";

/** Problems a person can act on. Anything else is a bug and is thrown as one. */
export class OrderError extends Error {}

export const orderInclude = {
  user: { select: { id: true, name: true, email: true } },
  items: { orderBy: { sort: "asc" } },
  events: { orderBy: { createdAt: "asc" } },
  payments: { orderBy: { receivedAt: "asc" } },
  shipments: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.OrderInclude;

export type FullOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** The price per unit in force: what was confirmed, or else what was quoted. */
export const unitCents = (i: { finalCents: number | null; quotedCents: number | null }) => i.finalCents ?? i.quotedCents;

export function orderTotals(order: Pick<FullOrder, "items" | "shippingCents" | "taxCents" | "confirmedTotal">) {
  const t = totals(
    order.items.filter((i) => !i.removed).map((i) => ({ quantity: i.quantity, msrpCents: i.msrpCents, cents: unitCents(i), state: i.finalCents !== null ? "CONFIRMED" : i.quotedState })),
  );
  return { ...t, totalCents: order.confirmedTotal ?? t.subtotalCents + (order.shippingCents ?? 0) + (order.taxCents ?? 0) };
}

const forMail = (o: FullOrder): mail.MailOrder => ({
  id: o.id,
  number: o.number,
  note: o.note,
  message: o.message,
  shippingCents: o.shippingCents,
  taxCents: o.taxCents,
  confirmedTotal: o.confirmedTotal,
  items: o.items.map((i) => ({ ...i, cents: unitCents(i), state: i.finalCents !== null ? "CONFIRMED" : i.quotedState })),
});

const reload = (tx: Prisma.TransactionClient, id: string) => tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude });

/**
 * Turns the cart into an order request. Prices are worked out again here, on the
 * server, and frozen onto the order. The client key makes a double tap harmless.
 */
export async function placeOrder(userId: string, clientKey: string, note: string): Promise<number> {
  const existing = await db.order.findUnique({ where: { clientKey }, select: { number: true, userId: true } });
  if (existing) {
    if (existing.userId !== userId) throw new OrderError("Please reload the page and try again.");
    return existing.number;
  }
  const lines = await cartOf(userId);
  if (!lines.length) throw new OrderError("Your cart is empty.");
  if (lines.some((l) => l.gone)) throw new OrderError("Something in your cart is no longer available. Remove it to continue.");

  const products = new Map(
    (await db.product.findMany({ where: { id: { in: lines.map((l) => l.card.id) } }, include: pricingInclude })).map((p) => [p.id, p]),
  );
  const inbox = await ownerInbox();

  try {
    return await db.$transaction(async (tx) => {
      const { id } = await tx.order.create({
        data: {
          clientKey,
          userId,
          note,
          items: {
            create: lines.map((l, sort) => {
              const p = products.get(l.card.id)!;
              const q = priceOf(p);
              return {
                productId: p.id, name: p.name, brandName: p.brand.name, imageUrl: l.card.image?.url, sourceUrl: p.sourceUrl, isSample: p.isSample,
                size: l.size, color: l.color, quantity: l.quantity, msrpCents: p.msrpCents,
                quotedCents: q.cents, quotedState: q.state, sourceName: q.sourceName, buyWith: q.sourceId, sort,
              };
            }),
          },
          events: { create: { status: "REQUESTED" } },
        },
      });
      await tx.cartItem.deleteMany({ where: { id: { in: lines.map((l) => l.id) } } });
      const order = await reload(tx, id);
      const m = forMail(order);
      await queueEmail(tx, [...inbox.map((to) => mail.ownerNewOrder(to, m, order.user, appUrl())), mail.customerOrderReceived(order.user, m, appUrl())]);
      return order.number;
    });
  } catch (error) {
    // Two taps raced: the first one won, and its order is the order.
    const won = await db.order.findUnique({ where: { clientKey }, select: { number: true, userId: true } });
    if (won?.userId === userId) return won.number;
    throw error;
  }
}

async function lock(tx: Prisma.TransactionClient, number: number): Promise<FullOrder> {
  const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "number" = ${number} FOR UPDATE`;
  if (!row) throw new OrderError("That order no longer exists.");
  return reload(tx, row.id);
}

/** An ordinary purchase at the shop's own price, with no program behind it. */
export const RETAIL = "retail";

/** Which items their program lets the owner buy for someone else today, because of a giftable mark or a brand's event. */
export async function giftableNow(tx: Prisma.TransactionClient, items: { id: string; productId: string | null; buyWith: string | null }[]): Promise<Set<string>> {
  const products = new Map((await tx.product.findMany({ where: { id: { in: items.flatMap((i) => i.productId ?? []) } }, include: pricingInclude })).map((p) => [p.id, p]));
  return new Set(items.filter((i) => {
    const p = i.productId ? products.get(i.productId) : undefined;
    const basis = p && giftBasis(p.offers.find((o) => o.sourceId === i.buyWith), p.brand.offers.find((o) => o.sourceId === i.buyWith), p.categories.map((c) => c.category.slug));
    return basis === "item" || basis === "event";
  }).map((i) => i.id));
}

/**
 * Stops an order that a program's rules don't clearly allow. Every item has to say
 * how it will be bought, and any program used has to have been marked as fine for
 * buying for someone else. A program that has since been deleted doesn't count.
 */
async function assertMayBuy(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  const items = await tx.orderItem.findMany({ where: { orderId, removed: false }, orderBy: { sort: "asc" } });
  const giftable = await giftableNow(tx, items);
  const programs = new Map((await tx.discountSource.findMany({ where: { id: { in: items.flatMap((i) => i.buyWith ?? []) } } })).map((s) => [s.id, s]));
  for (const i of items) {
    if (i.buyWith === RETAIL) continue;
    const program = i.buyWith ? programs.get(i.buyWith) : undefined;
    if (!program) throw new OrderError(`Choose how you'll buy ${i.name} first.`);
    if (program.recipientPolicy === "MEMBER_ONLY") throw new OrderError(`${program.name} is only for your own use, so ${i.name} can't be bought with it. Choose another way to buy it.`);
    if (program.recipientPolicy === "GIFTABLE_ONLY") {
      if (giftable.has(i.id)) continue;
      throw new OrderError(`${program.name} only allows this for items it marks as giftable. Check ${i.name} there, then note it in Connections, or choose another way to buy it.`);
    }
    if (program.recipientPolicy !== "ALLOWED") throw new OrderError(`Read ${program.name}'s rules on buying for someone else first, then say what they allow in Programs.`);
  }
}

export interface Confirmation {
  items: { id: string; buyWith: string | null; finalCents: number | null; costCents: number | null; quantity: number; removed: boolean }[];
  shippingCents: number;
  taxCents: number;
  message: string;
  requestPayment: boolean;
}

/** Fixes final prices and the total. Works again before payment, for corrections. */
export async function confirmOrder(number: number, c: Confirmation): Promise<void> {
  const methods = (await payMethods()).filter((m) => m.enabled);
  await db.$transaction(async (tx) => {
    const order = await lock(tx, number);
    if (!["REQUESTED", "CONFIRMED", "AWAITING_PAYMENT"].includes(order.status)) throw new OrderError("This order is already paid for, so its prices are fixed.");
    const given = new Map(c.items.map((i) => [i.id, i]));
    let subtotal = 0, kept = 0;
    for (const item of order.items) {
      const next = given.get(item.id);
      if (!next) throw new OrderError("The order changed while you were editing. Reload and try again.");
      if (!next.removed) {
        if (next.finalCents === null) throw new OrderError(`Set a price for ${item.name}, or mark it unavailable.`);
        subtotal += next.finalCents * next.quantity;
        kept += 1;
      }
      await tx.orderItem.update({
        where: { id: item.id },
        data: { removed: next.removed, quantity: next.quantity, finalCents: next.removed ? null : next.finalCents, costCents: next.costCents, buyWith: next.buyWith },
      });
    }
    if (!kept) throw new OrderError("Every item is marked unavailable. Cancel the order instead.");
    if (c.requestPayment) await assertMayBuy(tx, order.id);
    const status: OrderStatus = c.requestPayment ? "AWAITING_PAYMENT" : "CONFIRMED";
    await tx.order.update({
      where: { id: order.id },
      data: {
        shippingCents: c.shippingCents, taxCents: c.taxCents, message: c.message, confirmedTotal: subtotal + c.shippingCents + c.taxCents, status,
        events: {
          create: [
            ...(order.status === "REQUESTED" ? [{ status: "CONFIRMED" as const }] : [{ text: "Total updated" }]),
            ...(c.requestPayment && order.status !== "AWAITING_PAYMENT" ? [{ status: "AWAITING_PAYMENT" as const, createdAt: new Date(Date.now() + 1) }] : []),
          ],
        },
      },
    });
    const fresh = forMail(await reload(tx, order.id));
    const draft = c.requestPayment
      ? mail.customerPaymentDue(order.user, fresh, methods, appUrl())
      : mail.customerStatus(order.user, fresh, "CONFIRMED", c.message, [], appUrl());
    if (draft) await queueEmail(tx, [draft]);
  });
}

export async function recordPayment(number: number, p: { method: string; cents: number; reference: string }): Promise<void> {
  await db.$transaction(async (tx) => {
    const order = await lock(tx, number);
    if (order.confirmedTotal === null) throw new OrderError("Confirm the order's total before recording a payment.");
    if (order.status === "CANCELED") throw new OrderError("This order was canceled.");
    await tx.payment.create({ data: { orderId: order.id, ...p } });
    const paid = order.payments.reduce((sum, x) => sum + x.cents, 0) + p.cents;
    const settles = paid >= order.confirmedTotal && (order.status === "CONFIRMED" || order.status === "AWAITING_PAYMENT");
    if (settles) {
      await tx.order.update({ where: { id: order.id }, data: { status: "PAYMENT_RECEIVED", events: { create: { status: "PAYMENT_RECEIVED" } } } });
      const draft = mail.customerStatus(order.user, forMail(await reload(tx, order.id)), "PAYMENT_RECEIVED", "", [], appUrl());
      if (draft) await queueEmail(tx, [draft]);
    }
  });
}

/** Moves an order to any status. The owner may correct a mistake in either direction. */
export async function setStatus(number: number, status: OrderStatus, opts: { note: string; notify: boolean; shipment?: { carrier: string; trackingNumber: string; url: string } }): Promise<void> {
  await db.$transaction(async (tx) => {
    const order = await lock(tx, number);
    const needsTotal: OrderStatus[] = ["AWAITING_PAYMENT", "PAYMENT_RECEIVED", "ORDERED", "SHIPPED", "DELIVERED"];
    if (needsTotal.includes(status) && order.confirmedTotal === null) throw new OrderError("Confirm the order's prices and total first.");
    // Once it has been bought, the record can still be corrected freely.
    if (needsTotal.includes(status) && !["ORDERED", "SHIPPED", "DELIVERED"].includes(order.status)) await assertMayBuy(tx, order.id);
    if (opts.shipment) await tx.shipment.create({ data: { orderId: order.id, ...opts.shipment } });
    if (status !== order.status || opts.note) {
      await tx.order.update({ where: { id: order.id }, data: { status, events: { create: { status: status === order.status ? null : status, text: opts.note } } } });
    }
    if (!opts.notify) return;
    const fresh = await reload(tx, order.id);
    const tracking = fresh.shipments.map((s) => [s.carrier, s.trackingNumber, s.url].filter(Boolean).join(" "));
    const draft =
      status === "AWAITING_PAYMENT"
        ? mail.customerPaymentDue(order.user, forMail(fresh), (await payMethods()).filter((m) => m.enabled), appUrl())
        : mail.customerStatus(order.user, forMail(fresh), status, opts.note, status === "SHIPPED" ? tracking : [], appUrl());
    if (draft) await queueEmail(tx, [draft]);
  });
}

export async function addInternalNote(number: number, text: string): Promise<void> {
  const order = await db.order.findUnique({ where: { number }, select: { id: true } });
  if (!order) throw new OrderError("That order no longer exists.");
  await db.orderEvent.create({ data: { orderId: order.id, text, internal: true } });
}

// --------------------------------------------- what the customer can do

export async function customerCancel(userId: string, number: number): Promise<void> {
  const inbox = await ownerInbox();
  await db.$transaction(async (tx) => {
    const order = await lock(tx, number);
    if (order.userId !== userId) throw new OrderError("That order no longer exists.");
    if (order.status !== "REQUESTED") throw new OrderError(`This order is already ${STATUS_LABEL[order.status].toLowerCase()}. Send a message to change it.`);
    await tx.order.update({ where: { id: order.id }, data: { status: "CANCELED", events: { create: { status: "CANCELED", text: "Canceled before it was confirmed" } } } });
    await queueEmail(tx, inbox.map((to) => mail.ownerOrderCanceled(to, number, order.user, appUrl())));
  });
}

export async function customerSentPayment(userId: string, number: number, method: string): Promise<void> {
  const inbox = await ownerInbox();
  await db.$transaction(async (tx) => {
    const order = await lock(tx, number);
    if (order.userId !== userId) throw new OrderError("That order no longer exists.");
    if (order.status !== "AWAITING_PAYMENT" || order.confirmedTotal === null) throw new OrderError("This order isn't waiting for payment.");
    if (order.paymentSentAt) return;
    await tx.order.update({ where: { id: order.id }, data: { paymentSentAt: new Date(), paymentSentVia: method, events: { create: { text: `Payment sent by ${method}` } } } });
    await queueEmail(tx, inbox.map((to): Draft => mail.ownerPaymentSent(to, number, order.user, method, order.confirmedTotal!, appUrl())));
  });
}

/** What the gear was worth, what was charged and what it cost, over orders that are paid. Sample items don't count. */
export function ledger(orders: { items: { removed: boolean; isSample: boolean; quantity: number; msrpCents: number; finalCents: number | null; costCents: number | null }[] }[]) {
  const sum = { orders: 0, retailCents: 0, chargedCents: 0, savedCents: 0, costCents: 0, missingCosts: 0 };
  for (const o of orders) {
    const items = o.items.filter((i) => !i.removed && !i.isSample);
    if (items.length) sum.orders += 1;
    for (const i of items) {
      sum.retailCents += i.msrpCents * i.quantity;
      sum.chargedCents += (i.finalCents ?? 0) * i.quantity;
      if (i.costCents === null) sum.missingCosts += 1;
      else sum.costCents += i.costCents * i.quantity;
    }
  }
  sum.savedCents = Math.max(0, sum.retailCents - sum.chargedCents);
  return sum;
}
