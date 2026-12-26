"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, requireUser, startSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { done, fail, text, type FormState } from "@/lib/forms";
import { allow, clearLimit } from "@/lib/rate-limit";
import { hashPassword, hashToken, verifyPassword } from "@/lib/secrets";

const QUARTER_HOUR = 15 * 60 * 1000;
const MIN_PASSWORD = 10;

const passwordProblem = (p: string) => (p.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : p.length > 200 ? "That's longer than a password can be." : null);

/** Only a path on this site. "//elsewhere.com" and "/\elsewhere.com" are not. */
const localPath = (next: string) => (/^\/(?![/\\])[\w\-/?=&%.+*]*$/.test(next) ? next : "/");

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email", 200).toLowerCase();
  const password = String(form.get("password") ?? "").slice(0, 200);
  if (!email || !password) return fail("Enter your email and password.");

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const perPerson = `login:${email}`;
  if (!(await allow(perPerson, 8, QUARTER_HOUR)) || !(await allow(`login-ip:${ip}`, 40, QUARTER_HOUR))) return fail("Too many tries. Wait 15 minutes, then try again.");

  const user = await db.user.findUnique({ where: { email } });
  const right = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !right || user.disabledAt) return fail("That email and password don't match.");
  await clearLimit(perPerson);
  await startSession(user.id);
  redirect(localPath(text(form, "next", 3000)));
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/login");
}

/** Uses an access link once: sets the password and signs the person in. */
export async function acceptInvite(token: string, _: FormState, form: FormData): Promise<FormState> {
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  const passwordHash = await hashPassword(password);
  const userId = await db.$transaction(async (tx) => {
    // The update claims the link, so two tabs can't both use it.
    const { count } = await tx.accessLink.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() }, user: { disabledAt: null } },
      data: { usedAt: new Date() },
    });
    if (count !== 1) return null;
    const link = await tx.accessLink.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
    await tx.user.update({ where: { id: link.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: link.userId } });
    return link.userId;
  });
  if (!userId) return fail("This link has already been used or has expired. Ask for a new one.");
  await startSession(userId);
  redirect("/");
}

export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser();
  if (!(await allow(`password:${me.id}`, 8, QUARTER_HOUR))) return fail("Too many tries. Wait 15 minutes, then try again.");
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(String(form.get("current") ?? "").slice(0, 200), passwordHash))) return fail("Your current password isn't right.");
  const next = String(form.get("password") ?? "");
  const problem = passwordProblem(next);
  if (problem) return fail(problem);
  await db.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(next) } });
  // Everywhere else is signed out. This device carries on.
  await db.session.deleteMany({ where: { userId: me.id } });
  await startSession(me.id);
  return done("Password changed. Other devices have been signed out.");
}
