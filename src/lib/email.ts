import "server-only";
import type { EmailMessage, Prisma } from "@prisma/client";
import { after } from "next/server";
import { db } from "./db";

/**
 * Automatic email is optional, and off until RESEND_API_KEY and EMAIL_FROM are
 * set. While it's off nothing is written or waits, and people send their own
 * message instead (message.ts). While it's on, an email is written to the
 * database in the same transaction as the event it is about, then sent. If
 * sending fails it goes out on the next attempt.
 */

export interface Draft {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

const MAX_ATTEMPTS = 8;
/** Older than this, a notice is no longer news: it stays in the dashboard and only goes out if asked for. */
const STALE_MS = 3 * 864e5;

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function queueEmail(tx: Prisma.TransactionClient, drafts: Draft[]): Promise<void> {
  if (drafts.length && emailConfigured()) await tx.emailMessage.createMany({ data: drafts });
}

async function send(message: EmailMessage): Promise<string | null> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
        // Resend drops a repeat of the same key, so a retry can't send twice.
        "idempotency-key": `prodeal-${message.id}`,
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return null;
    return `Resend answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`;
  } catch (error) {
    return `Resend could not be reached: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Sends whatever is waiting. `force` also sends messages that are old or ran out of attempts. */
export async function flushEmail(force = false): Promise<{ sent: number; failed: number }> {
  const tally = { sent: 0, failed: 0 };
  if (!emailConfigured()) return tally;
  const waiting = await db.emailMessage.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, ...(force ? {} : { attempts: { lt: MAX_ATTEMPTS }, createdAt: { gt: new Date(Date.now() - STALE_MS) } }) },
    orderBy: { createdAt: "asc" },
    take: 25,
  });
  for (const message of waiting) {
    const error = await send(message);
    await db.emailMessage.update({
      where: { id: message.id },
      data: error
        ? { status: "FAILED", error, attempts: { increment: 1 } }
        : { status: "SENT", error: "", sentAt: new Date(), attempts: { increment: 1 } },
    });
    if (error) {
      console.error(`Email ${message.id} not sent. ${error}`);
      tally.failed += 1;
    } else tally.sent += 1;
  }
  return tally;
}

/** Sends once the page has answered, so nobody waits on a mail server. */
export function sendSoon(): void {
  after(() => flushEmail().catch((error) => console.error("Email could not be sent.", error)));
}
