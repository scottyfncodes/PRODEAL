import type { GearStatus } from "@prisma/client";

/** The way a request normally goes. DECLINED can happen along the way, from either side. */
export const FLOW = ["REQUESTED", "QUOTED", "ACCEPTED", "PAID", "ORDERED", "SHIPPED", "COMPLETED"] as const satisfies readonly GearStatus[];
export const STATUSES: readonly GearStatus[] = [...FLOW, "DECLINED"];

export const STATUS_LABEL: Record<GearStatus, string> = {
  REQUESTED: "Requested",
  QUOTED: "Quoted",
  ACCEPTED: "Accepted",
  PAID: "Paid",
  ORDERED: "Ordered",
  SHIPPED: "Shipped",
  COMPLETED: "Completed",
  DECLINED: "Declined",
};

/** What the status means for the person waiting. */
export const STATUS_NOTE: Record<GearStatus, string> = {
  REQUESTED: "The real price and stock are being checked. Nothing is owed until you say yes to a price.",
  QUOTED: "This is the real price, checked and in stock. Say yes and it’s yours.",
  ACCEPTED: "You said yes. Payment comes next, and it’s arranged directly.",
  PAID: "Payment is in. Your gear gets ordered next.",
  ORDERED: "It’s been ordered. Tracking follows once it ships.",
  SHIPPED: "On its way to you.",
  COMPLETED: "It’s yours. Enjoy it out there.",
  DECLINED: "This one didn’t go ahead.",
};

/** What the owner does next, for each status that waits on them. */
export const OWNER_NEXT: Partial<Record<GearStatus, { note: string; go: string }>> = {
  REQUESTED: { note: "Check the price, stock and rules", go: "Quote" },
  ACCEPTED: { note: "Said yes. Collect the payment", go: "Mark paid" },
  PAID: { note: "Paid. Place the order", go: "Mark ordered" },
};
