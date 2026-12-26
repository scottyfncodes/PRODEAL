import type { Metadata } from "next";
import Link from "next/link";
import { acceptInvite } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms";
import { Gate } from "@/components/Gate";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/secrets";

export const metadata: Metadata = { title: "Welcome", referrer: "no-referrer" };

export default async function Welcome({ params }: PageProps<"/welcome/[token]">) {
  const { token } = await params;
  const link = await db.accessLink.findFirst({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() }, user: { disabledAt: null } },
    include: { user: { select: { name: true, email: true, passwordHash: true } } },
  });
  if (!link) {
    return (
      <Gate>
        <h1>This link has run out</h1>
        <p>Each link works once, for 14 days. Ask for a new one, or sign in if you already chose a password.</p>
        <Link className="btn wide" href="/login">Sign in</Link>
      </Gate>
    );
  }
  const returning = Boolean(link.user.passwordHash);
  return (
    <Gate>
      <h1>{returning ? "Choose a new password" : `Welcome, ${link.user.name.split(" ")[0]}`}</h1>
      {!returning && <p>Good outdoor brands, and what they really cost through the family. Choose a password and it&rsquo;s yours.</p>}
      <ActionForm action={acceptInvite.bind(null, token)} submit={returning ? "Save password" : "Open PRODEAL"} buttonClass="btn wide">
        <input type="hidden" name="username" autoComplete="username" value={link.user.email} readOnly />
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="new-password" minLength={10} required aria-describedby="pw" /><small className="hint" id="pw">At least 10 characters. You&rsquo;ll sign in as {link.user.email}.</small></label>
      </ActionForm>
    </Gate>
  );
}
