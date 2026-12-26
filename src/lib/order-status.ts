import type { OrderStatus } from "@prisma/client";

export const ORDER_FLOW = [
  "REQUESTED",
  "CONFIRMED",
  "AWAITING_PAYMENT",
  "PAYMENT_RECEIVED",
  "ORDERED",
  "SHIPPED",
  "DELIVERED",
] as const satisfies readonly OrderStatus[];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  REQUESTED: "Requested",
  CONFIRMED: "Confirmed",
  AWAITING_PAYMENT: "Awaiting payment",
  PAYMENT_RECEIVED: "Payment received",
  ORDERED: "Ordered",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELED: "Canceled",
};

/** What the status means for the person waiting. */
export const STATUS_NOTE: Record<OrderStatus, string> = {
  REQUESTED: "Your request is in. Prices and availability are being checked.",
  CONFIRMED: "Everything is confirmed. Payment details are next.",
  AWAITING_PAYMENT: "Your total is final. Send payment whenever you're ready.",
  PAYMENT_RECEIVED: "Payment is in. Your gear gets ordered next.",
  ORDERED: "Ordered from the brand. Tracking follows once it ships.",
  SHIPPED: "On its way to you.",
  DELIVERED: "Delivered. Enjoy it out there.",
  CANCELED: "This order was canceled.",
};

export const ACTIVE_STATUSES: OrderStatus[] = ["REQUESTED", "CONFIRMED", "AWAITING_PAYMENT", "PAYMENT_RECEIVED", "ORDERED", "SHIPPED"];

/** Statuses in which the money has been settled, so the savings are real. */
export const PAID_STATUSES: OrderStatus[] = ["PAYMENT_RECEIVED", "ORDERED", "SHIPPED", "DELIVERED"];
