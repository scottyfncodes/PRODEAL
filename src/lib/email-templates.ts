import type { Draft } from "./email";
import { moneyExact } from "./money";
import { STATUS_LABEL } from "./order-status";
import { totals, type PriceState } from "./pricing";
import { plural } from "./text";
import type { OrderStatus } from "@prisma/client";

/** Emails are plain tables with inline styles: the only thing every inbox agrees on. */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const INK = "#23261f", MUTED = "#646559", GREEN = "#1d3a2f", PAPER = "#f5f1e8", RULE = "#ddd6c7";
const SERIF = "Georgia,'Times New Roman',serif", SANS = "-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif";

function shell(title: string, body: string, button?: { label: string; url: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;background:${PAPER};color:${INK};font-family:${SANS};font-size:16px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="font-family:${SERIF};font-size:20px;letter-spacing:3px;color:${GREEN};padding-bottom:28px">PRODEAL</td></tr>
<tr><td style="font-family:${SERIF};font-size:28px;line-height:1.2;padding-bottom:16px">${esc(title)}</td></tr>
<tr><td>${body}</td></tr>
${button ? `<tr><td style="padding:28px 0 8px"><a href="${esc(button.url)}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;padding:14px 24px;border-radius:3px;font-weight:600">${esc(button.label)}</a></td></tr>` : ""}
<tr><td style="padding-top:36px;color:${MUTED};font-size:13px">PRODEAL by HaveAnApp. A private shop, for you alone.</td></tr>
</table></td></tr></table></body></html>`;
}

const para = (text: string) => `<p style="margin:0 0 14px">${esc(text).replace(/\n/g, "<br>")}</p>`;

export interface MailItem {
  name: string;
  brandName: string;
  size: string;
  color: string;
  quantity: number;
  msrpCents: number;
  cents: number | null;
  state: PriceState;
  sourceName?: string | null;
  sourceUrl?: string | null;
  removed?: boolean;
}

export interface MailOrder {
  id: string;
  number: number;
  note: string;
  message: string;
  shippingCents: number | null;
  taxCents: number | null;
  confirmedTotal: number | null;
  items: MailItem[];
}

const options = (i: MailItem) => [i.size && `Size ${i.size}`, i.color, `Qty ${i.quantity}`].filter(Boolean).join(", ");
const priceText = (i: MailItem) =>
  i.removed ? "Not available" : i.cents === null ? "To be priced" : `${moneyExact(i.cents * i.quantity)}${i.state === "ESTIMATED" ? " est." : ""}`;

function itemTable(items: MailItem[], forOwner: boolean): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${RULE};margin-top:8px">${items
    .map((i) => {
      const owner = forOwner
        ? `<br><span style="color:${MUTED};font-size:13px">${[
            `Retail ${moneyExact(i.msrpCents)} each`,
            i.cents !== null ? `quoted ${moneyExact(i.cents)} each` : "",
            i.sourceName ? `via ${esc(i.sourceName)}` : "",
            i.sourceUrl ? `<a href="${esc(i.sourceUrl)}" style="color:${GREEN}">product page</a>` : "",
          ].filter(Boolean).join(" · ")}</span>`
        : "";
      return `<tr><td style="padding:12px 12px 12px 0;border-bottom:1px solid ${RULE};vertical-align:top"><strong>${esc(i.name)}</strong><br><span style="color:${MUTED};font-size:14px">${esc(i.brandName)}. ${esc(options(i))}</span>${owner}</td><td align="right" style="padding:12px 0;border-bottom:1px solid ${RULE};vertical-align:top;white-space:nowrap">${priceText(i)}</td></tr>`;
    })
    .join("")}</table>`;
}

function sums(order: MailOrder): [string, string][] {
  const t = totals(order.items.filter((i) => !i.removed));
  const final = order.confirmedTotal !== null;
  const rows: [string, string][] = [
    ["Retail value", moneyExact(t.retailCents)],
    [final ? "Savings" : "Estimated savings", `-${moneyExact(t.savingsCents)}`],
  ];
  if (t.unpricedLines) rows.push(["Still to be priced", plural(t.unpricedLines, "item")]);
  rows.push(["Shipping", order.shippingCents === null ? "To be confirmed" : order.shippingCents === 0 ? "Free" : moneyExact(order.shippingCents)]);
  rows.push(["Tax", order.taxCents === null ? "To be confirmed" : moneyExact(order.taxCents)]);
  rows.push([
    final ? "Total" : "Estimated total",
    moneyExact(order.confirmedTotal ?? t.subtotalCents + (order.shippingCents ?? 0) + (order.taxCents ?? 0)),
  ]);
  return rows;
}

const sumTable = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding-top:10px">${rows
    .map(([k, v], n) => {
      const last = n === rows.length - 1 ? "font-weight:700;padding-top:10px" : `color:${MUTED}`;
      return `<tr><td style="padding:3px 0;${last}">${esc(k)}</td><td align="right" style="padding:3px 0;${last}">${esc(v)}</td></tr>`;
    })
    .join("")}</table>`;

function plain(title: string, lines: string[], order: MailOrder | null, forOwner: boolean, button?: { label: string; url: string }): string {
  const out = [title, "", ...lines, ""];
  if (order) {
    for (const i of order.items) {
      out.push(`${i.brandName} ${i.name}`, `  ${options(i)}: ${priceText(i)}`);
      if (forOwner) {
        out.push(`  Retail ${moneyExact(i.msrpCents)} each${i.cents !== null ? `, quoted ${moneyExact(i.cents)} each` : ""}${i.sourceName ? ` via ${i.sourceName}` : ""}`);
        if (i.sourceUrl) out.push(`  ${i.sourceUrl}`);
      }
    }
    out.push("", ...sums(order).map(([k, v]) => `${k}: ${v}`), "");
  }
  if (button) out.push(`${button.label}: ${button.url}`, "");
  out.push("PRODEAL by HaveAnApp");
  return out.join("\n");
}

interface Person { name: string; email: string }

function orderMail(to: string, subject: string, title: string, lines: string[], order: MailOrder, button: { label: string; url: string }, opts: { owner?: boolean; replyTo?: string } = {}): Draft {
  return {
    to,
    subject,
    replyTo: opts.replyTo,
    orderId: order.id,
    html: shell(title, lines.map(para).join("") + itemTable(order.items, Boolean(opts.owner)) + sumTable(sums(order)), button),
    text: plain(title, lines, order, Boolean(opts.owner), button),
  };
}

export function ownerNewOrder(to: string, order: MailOrder, customer: Person, app: string): Draft {
  const t = totals(order.items);
  const lines = [`${customer.name} (${customer.email}) asked for ${plural(t.units, "item")}.`];
  if (order.note) lines.push(`Note: ${order.note}`);
  return orderMail(to, `Order request #${order.number} from ${customer.name}`, `Order request #${order.number}`, lines, order,
    { label: "Review and confirm", url: `${app}/admin/orders/${order.number}` }, { owner: true, replyTo: customer.email });
}

export function customerOrderReceived(customer: Person, order: MailOrder, app: string): Draft {
  return orderMail(customer.email, `We have your request, #${order.number}`, "Your request is in", [
    "Prices and availability are being checked with each brand. You'll get one more email with your final total before anything is paid for.",
  ], order, { label: "View your order", url: `${app}/orders/${order.number}` });
}

export interface PayLine { label: string; handle: string; instructions: string }

export function customerPaymentDue(customer: Person, order: MailOrder, methods: PayLine[], app: string): Draft {
  const lines = [`Everything is confirmed. Your total is ${moneyExact(order.confirmedTotal ?? 0)}.`];
  if (order.message) lines.push(order.message);
  if (methods.length) {
    lines.push(["Pay with any of these:", ...methods.map((m) => `${m.label}: ${m.handle}${m.instructions ? ` (${m.instructions})` : ""}`)].join("\n"));
    lines.push(`Please add "PRODEAL #${order.number}" as the note.`);
  }
  return orderMail(customer.email, `Order #${order.number} is ready for payment`, "Your order is confirmed", lines, order,
    { label: "See payment options", url: `${app}/orders/${order.number}` });
}

const STATUS_COPY: Partial<Record<OrderStatus, [subject: string, title: string, line: string]>> = {
  CONFIRMED: ["is confirmed", "Your order is confirmed", "Prices and availability check out. Payment details are on the way."],
  PAYMENT_RECEIVED: ["is paid", "Payment received", "Thank you. Your gear gets ordered next."],
  ORDERED: ["has been ordered", "Your gear is ordered", "It's been ordered from the brand. You'll hear again when it ships."],
  SHIPPED: ["has shipped", "On its way", "Your order has shipped."],
  DELIVERED: ["was delivered", "Delivered", "Your order has arrived. Enjoy it out there."],
  CANCELED: ["was canceled", "Your order was canceled", "Nothing more is needed from you."],
};

export function customerStatus(customer: Person, order: MailOrder, status: OrderStatus, note: string, tracking: string[], app: string): Draft | null {
  const copy = STATUS_COPY[status];
  if (!copy) return null;
  const lines = [copy[2]];
  if (note) lines.push(note);
  if (tracking.length) lines.push(tracking.join("\n"));
  return orderMail(customer.email, `Order #${order.number} ${copy[0]}`, copy[1], lines, order, { label: "View your order", url: `${app}/orders/${order.number}` });
}

function simple(to: string, subject: string, title: string, lines: string[], button: { label: string; url: string }, replyTo?: string): Draft {
  return { to, subject, replyTo, html: shell(title, lines.map(para).join(""), button), text: plain(title, lines, null, false, button) };
}

export const ownerPaymentSent = (to: string, number: number, customer: Person, method: string, cents: number, app: string) =>
  simple(to, `${customer.name} says order #${number} is paid`, "Payment sent", [
    `${customer.name} says they sent ${moneyExact(cents)} by ${method}. Check that it arrived, then record it.`,
  ], { label: "Record the payment", url: `${app}/admin/orders/${number}` }, customer.email);

export const ownerOrderCanceled = (to: string, number: number, customer: Person, app: string) =>
  simple(to, `${customer.name} canceled order #${number}`, `Order #${number} was canceled`, [
    `${customer.name} canceled it before it was confirmed. Nothing needs doing.`,
  ], { label: "View the order", url: `${app}/admin/orders/${number}` }, customer.email);

export const ownerNewRequest = (to: string, customer: Person, r: { url: string; title: string; size: string; color: string; quantity: number; notes: string }, app: string) =>
  simple(to, `${customer.name} is looking for ${r.title || "something not in the shop"}`, "A product request", [
    `${customer.name} asked if you can get this:`,
    [r.title, r.url, [r.size && `Size ${r.size}`, r.color, `Qty ${r.quantity}`].filter(Boolean).join(", "), r.notes].filter(Boolean).join("\n"),
  ], { label: "Open the request", url: `${app}/admin/requests` }, customer.email);

export const customerRequestAdded = (customer: Person, title: string, slug: string, reply: string, app: string) =>
  simple(customer.email, `${title} is in the shop`, "We found it", [
    `${title}, the one you asked for, is now in the shop with your price.`, ...(reply ? [reply] : []),
  ], { label: "See your price", url: `${app}/p/${slug}` });

export const customerRequestDeclined = (customer: Person, title: string, reply: string, app: string) =>
  simple(customer.email, `About ${title || "your request"}`, "This one isn't available", [
    `${title || "The item you asked for"} can't be ordered through PRODEAL right now.`, ...(reply ? [reply] : []),
  ], { label: "Keep browsing", url: `${app}/shop` });

export const customerInvite = (customer: Person, link: string) =>
  simple(customer.email, "Your invitation to PRODEAL", `Welcome, ${customer.name.split(" ")[0]}`, [
    "You have your own private outdoor shop. Choose a password and it's yours.",
    "The link works once, for 14 days.",
  ], { label: "Open your shop", url: link });

export const statusLabel = (s: OrderStatus) => STATUS_LABEL[s];
