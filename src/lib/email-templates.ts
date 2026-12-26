import type { GearRequest, GearStatus } from "@prisma/client";
import type { Draft } from "./email";
import { optionsText } from "./message";
import { moneyExact } from "./money";
import { quoteRows, rangeText } from "./pricing";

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
<tr><td style="padding-top:36px;color:${MUTED};font-size:13px">PRODEAL by HaveAnApp. Private, and by invitation.</td></tr>
</table></td></tr></table></body></html>`;
}

const para = (text: string) => `<p style="margin:0 0 14px">${esc(text).replace(/\n/g, "<br>")}</p>`;

interface Person { name: string; email: string }
type Asked = GearRequest & { user: Person };

/** What was asked for, and the price once there is one. */
function facts(r: Asked, forOwner: boolean): [string, string][] {
  const quoted = r.priceCents !== null && r.shippingCents !== null && r.taxCents !== null;
  return [
    [r.brandName, r.product],
    ["Details", optionsText(r)],
    ...(r.retailCents ? [["Listed price", moneyExact(r.retailCents)] as [string, string]] : []),
    ...(!quoted && r.estLowCents !== null && r.estHighCents !== null ? [["Estimate", `${rangeText(r.estLowCents, r.estHighCents)} each`] as [string, string]] : []),
    ...(quoted ? quoteRows({ quantity: r.quantity, priceCents: r.priceCents!, shippingCents: r.shippingCents!, taxCents: r.taxCents! }) : []),
    ...(forOwner && r.notes ? [["Note", r.notes] as [string, string]] : []),
    ...(r.url ? [["Product page", r.url] as [string, string]] : []),
  ];
}

const table = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${RULE};margin-top:8px">${rows
    .map(([k, v]) => `<tr><td style="padding:10px 16px 10px 0;border-bottom:1px solid ${RULE};vertical-align:top;color:${MUTED}">${esc(k)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid ${RULE};vertical-align:top;word-break:break-word${k === "Total" ? ";font-weight:700" : ""}">${/^https?:/.test(v) ? `<a href="${esc(v)}" style="color:${GREEN}">Open it</a>` : esc(v)}</td></tr>`)
    .join("")}</table>`;

function compose(to: string, subject: string, title: string, lines: string[], rows: [string, string][], button: { label: string; url: string }, replyTo?: string): Draft {
  const said = lines.filter(Boolean);
  return {
    to, subject, replyTo,
    html: shell(title, said.map(para).join("") + (rows.length ? table(rows) : ""), button),
    text: [title, "", ...said, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", `${button.label}: ${button.url}`, "", "PRODEAL by HaveAnApp"].join("\n"),
  };
}

/** Only this one names the pro deal site: it goes to the owner alone. */
export const ownerNewRequest = (to: string, r: Asked, site: string | undefined, app: string) =>
  compose(to, `Gear request #${r.number}: ${r.brandName} ${r.product}`, `Gear request #${r.number}`, [`${r.user.name} would like this. Check the price and stock, then send a quote.`], [...(site ? [["Pro deal site (only you see this)", site] as [string, string]] : []), ...facts(r, true)], { label: "Open the request", url: `${app}/admin/requests/${r.number}` }, r.user.email);

export const ownerAnswer = (to: string, r: Asked, note: string, app: string) =>
  compose(to, r.status === "ACCEPTED" ? `${r.user.name} said yes to #${r.number}` : `${r.user.name} passed on #${r.number}`, r.status === "ACCEPTED" ? "They said yes" : "Not this one",
    [r.status === "ACCEPTED" ? `${r.user.name} agreed to ${moneyExact(r.totalCents ?? 0)}. Payment is next.` : `${r.user.name} isn’t going ahead. Nothing needs doing.`, note], facts(r, true), { label: "Open the request", url: `${app}/admin/requests/${r.number}` }, r.user.email);

const UPDATE: Record<GearStatus, [subject: string, title: string, line: string]> = {
  REQUESTED: ["We have your request", "Your request is in", "The real price and stock are being checked. Nothing is owed until you say yes to a price."],
  QUOTED: ["Your price is ready", "Your price is ready", "It’s been checked, and it’s in stock. Take a look, then say yes or no."],
  ACCEPTED: ["You said yes", "It’s a yes", "Payment is next. It’s arranged directly, never through this site."],
  PAID: ["Payment received", "Payment received", "Thank you. Your gear gets ordered next."],
  ORDERED: ["It’s ordered", "Your gear is ordered", "You’ll hear again when it ships."],
  SHIPPED: ["It’s on its way", "On its way", "Your gear has shipped."],
  COMPLETED: ["All yours", "All yours", "Your gear has arrived. Enjoy it out there."],
  DECLINED: ["Not this time", "Not this time", "This one can’t go ahead."],
};

/** Every status change, to the person who asked. Never says which program it's bought through. */
export function requesterUpdate(r: Asked, note: string, pay: string, replyTo: string | undefined, app: string): Draft {
  const [subject, title, line] = UPDATE[r.status];
  const tracking = r.status === "SHIPPED" ? [r.carrier, r.trackingNumber, r.trackingUrl].filter(Boolean).join(" ") : "";
  return compose(r.user.email, `${subject}: ${r.brandName} ${r.product}`, title, [line, note, tracking, r.status === "ACCEPTED" ? pay : ""], facts(r, false), { label: r.status === "QUOTED" ? "See your price" : "See your request", url: `${app}/requests/${r.number}` }, replyTo);
}

export const requesterInvite = (person: Person, link: string) =>
  compose(person.email, "Your invitation to PRODEAL", `Welcome, ${person.name.split(" ")[0]}`, ["You have your own private gear directory: good brands, and what they really cost through the family. Choose a password and it’s yours.", "The link works once, for 14 days."], [], { label: "Open PRODEAL", url: link });
