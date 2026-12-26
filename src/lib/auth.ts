import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { User } from "@prisma/client";
import { db } from "./db";
import { hashToken, newToken } from "./secrets";
import { SESSION_COOKIE } from "./session-cookie";

const DAYS = 24 * 60 * 60 * 1000;
const SESSION_LENGTH = 180 * DAYS;
export const INVITE_LENGTH = 14 * DAYS;

export type SignedIn = Pick<User, "id" | "email" | "name" | "role">;

export async function startSession(userId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_LENGTH);
  await db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

/** The signed-in person, or null. Looked up once per request. */
export const currentUser = cache(async (): Promise<SignedIn | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.expiresAt <= new Date() || session.user.disabledAt) return null;
  const { id, email, name, role, lastSeenAt } = session.user;
  if (!lastSeenAt || Date.now() - lastSeenAt.getTime() > 60 * 60 * 1000) {
    await db.user.update({ where: { id }, data: { lastSeenAt: new Date() } });
  }
  return { id, email, name, role };
});

/** Every page and every action calls one of these two itself: a layout is not a lock. */
export async function requireUser(): Promise<SignedIn> {
  return (await currentUser()) ?? redirect("/login");
}

export async function requireAdmin(): Promise<SignedIn> {
  const user = await requireUser();
  if (user.role !== "ADMIN") notFound();
  return user;
}

/** A single-use link for choosing a password. Any earlier unused link stops working. */
export async function createAccessLink(userId: string): Promise<string> {
  const token = newToken();
  await db.$transaction([
    db.accessLink.deleteMany({ where: { userId, usedAt: null } }),
    db.accessLink.create({ data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_LENGTH) } }),
  ]);
  return `${appUrl()}/welcome/${token}`;
}

export function appUrl(): string {
  const url = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return url.replace(/\/+$/, "");
}
