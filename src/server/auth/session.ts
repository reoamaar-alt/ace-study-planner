import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isSecureOrigin } from "@/lib/env";
import { prisma } from "../db";
import { randomToken, sha256Hex } from "../crypto";

/**
 * Server-side sessions. The browser only ever holds a random 256-bit token in an HTTP-only,
 * SameSite=Lax (and Secure over HTTPS) cookie; the database holds only its SHA-256, so a database
 * leak cannot be replayed as a login. Sessions can be revoked server-side (sign-out, account delete).
 */
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const RENEW_WHEN_LEFT_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionCookieName(): string {
  // The __Host- prefix pins the cookie to this exact host over HTTPS.
  return isSecureOrigin() ? "__Host-gp_session" : "gp_session";
}

export function sessionCookieOptions(expires: Date) {
  return { httpOnly: true, sameSite: "lax" as const, secure: isSecureOrigin(), path: "/", expires };
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  studentLevel: "HIGH_SCHOOL" | "COLLEGE";
}

/** Creates a session row and returns the raw token (only ever sent to the browser as a cookie). */
export async function createSessionRecord(userId: string, now = new Date()) {
  const token = randomToken(32);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  await prisma.session.create({ data: { userId, tokenHash: sha256Hex(token), expiresAt } });
  return { token, expiresAt };
}

/** Resolves a raw token to its user, or null when unknown/expired. */
export async function lookupSession(token: string, now = new Date()) {
  const row = await prisma.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    select: {
      id: true,
      expiresAt: true,
      user: { select: { id: true, email: true, displayName: true, studentLevel: true } },
    },
  });
  if (!row || row.expiresAt <= now) return null;
  return { sessionId: row.id, expiresAt: row.expiresAt, user: row.user };
}

export async function startSession(userId: string): Promise<void> {
  const { token, expiresAt } = await createSessionRecord(userId);
  (await cookies()).set(sessionCookieName(), token, sessionCookieOptions(expiresAt));
}

/** Current user for this request (cached per request). Returns null when signed out. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(sessionCookieName())?.value;
  if (!token) return null;
  const found = await lookupSession(token);
  if (!found) return null;
  // Sliding renewal: keep active students signed in without making sessions immortal.
  if (found.expiresAt.getTime() - Date.now() < RENEW_WHEN_LEFT_MS) {
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await prisma.session.update({ where: { id: found.sessionId }, data: { expiresAt } });
    try {
      jar.set(sessionCookieName(), token, sessionCookieOptions(expiresAt));
    } catch {
      /* cookies are read-only while rendering a page; renewal happens on the next action */
    }
  }
  return found.user;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(sessionCookieName())?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256Hex(token) } });
  jar.delete(sessionCookieName());
}
