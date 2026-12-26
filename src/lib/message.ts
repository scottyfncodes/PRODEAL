import { STATUS_LABEL } from "./gear-status";
import { moneyExact } from "./money";
import { rangeText } from "./pricing";
import type { GearRequest } from "@prisma/client";

/**
 * Messages people send themselves, from their own phone. The request is already
 * saved by then: this only makes sure someone looks. Nothing here needs a mail
 * service, and nothing is sent until the person taps send.
 */

export interface Message { subject: string; body: string }

type Facts = Pick<GearRequest, "number" | "brandName" | "product" | "url" | "size" | "color" | "quantity" | "retailCents" | "estLowCents" | "estHighCents" | "notes" | "status" | "totalCents" | "carrier" | "trackingNumber" | "trackingUrl">;

export const optionsText = (r: Pick<Facts, "size" | "color" | "quantity">) => [r.size && `Size ${r.size}`, r.color, `Qty ${r.quantity}`].filter(Boolean).join(", ");
const named = (r: Facts) => (r.product.toLowerCase().startsWith(r.brandName.toLowerCase()) ? r.product : `${r.brandName} ${r.product}`);

/** From the requester, to the owner. */
export function toOwner(r: Facts, owner: string, app: string, askHowToPay = false): Message {
  const link = `${app}/admin/requests/${r.number}`;
  if (r.status === "ACCEPTED") return { subject: `Yes to #${r.number}: ${named(r)}`, body: [`Hi ${owner}, yes please to #${r.number}, the ${named(r)}, at ${moneyExact(r.totalCents ?? 0)}.`, askHowToPay ? "How should I pay you?" : "Payment is on its way.", link].join("\n") };
  const listed = r.retailCents ? `Listed at ${moneyExact(r.retailCents)}${r.estLowCents !== null && r.estHighCents !== null ? `, maybe ${rangeText(r.estLowCents, r.estHighCents)} for us` : ""}` : "";
  return {
    subject: `Gear request #${r.number}: ${named(r)}`,
    body: [`Hi ${owner}, could you check this for me?`, "", ...[named(r), optionsText(r), listed, r.url, r.notes && `Note: ${r.notes}`].filter(Boolean), "", `Request #${r.number}: ${link}`].join("\n"),
  };
}

/** From the owner, to the requester. */
export function toRequester(r: Facts, name: string, app: string): Message {
  const total = moneyExact(r.totalCents ?? 0), what = `the ${named(r)}`;
  const line = {
    REQUESTED: `I’m looking into ${what}.`,
    QUOTED: `I checked on ${what}. It’s in stock, and comes to ${total} all in. Want it?`,
    ACCEPTED: `Great, ${what} is yours for ${total}. Payment details are on the page.`,
    PAID: `Got your payment for ${what}, thank you. I’ll order it next.`,
    ORDERED: `Your ${named(r)} is ordered.`,
    SHIPPED: `Your ${named(r)} is on its way.${[r.carrier, r.trackingNumber].some(Boolean) ? ` ${[r.carrier, r.trackingNumber].filter(Boolean).join(" ")}` : ""}`,
    COMPLETED: `Your ${named(r)} should be there. Enjoy it!`,
    DECLINED: `Sorry, I can’t get ${what} this time.`,
  }[r.status];
  return { subject: `${STATUS_LABEL[r.status]}: ${named(r)}`, body: [`Hi ${name.split(" ")[0]}, ${line[0].toLowerCase() === "i" ? line : line[0].toLowerCase() + line.slice(1)}`, `${app}/requests/${r.number}`].join("\n") };
}

/** Opens the phone's own messages app. The "?&" is what both iPhone and Android understand. No number means they pick the person. */
export const smsLink = (phone: string, m: Message) => `sms:${phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(m.body)}`;
export const mailLink = (email: string, m: Message) => `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
