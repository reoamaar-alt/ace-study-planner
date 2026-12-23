"use server";

import { redirect } from "next/navigation";
import { authenticate, registerUser, type FieldErrors } from "@/server/auth/accounts";
import { endSession, startSession } from "@/server/auth/session";
import { getEnv } from "@/lib/env";
import { assertSameOrigin, clientKey } from "@/server/csrf";
import { rateLimit } from "@/server/rate-limit";

export interface AuthFormState {
  error?: string;
  fieldErrors?: FieldErrors;
  /** Non-secret values echoed back so a failed submit does not wipe the form (passwords are never echoed). */
  values?: { email?: string; displayName?: string; studentLevel?: string };
}

const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");

export async function signUpAction(_prev: AuthFormState | undefined, fd: FormData): Promise<AuthFormState> {
  await assertSameOrigin();
  const values = { email: str(fd, "email"), displayName: str(fd, "displayName"), studentLevel: str(fd, "studentLevel") };
  const limit = rateLimit(`signup:${await clientKey()}`, getEnv().SIGNUP_LIMIT_PER_HOUR, 60 * 60 * 1000);
  if (!limit.ok) return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, values };

  const result = await registerUser({
    displayName: str(fd, "displayName"),
    email: str(fd, "email"),
    password: str(fd, "password"),
    studentLevel: str(fd, "studentLevel"),
    attested13Plus: fd.get("attested13Plus") === "on",
  });
  if (!result.ok) return { error: result.message, fieldErrors: result.fieldErrors, values };
  await startSession(result.userId);
  redirect("/connect?welcome=1");
}

export async function signInAction(_prev: AuthFormState | undefined, fd: FormData): Promise<AuthFormState> {
  await assertSameOrigin();
  const email = str(fd, "email").trim().toLowerCase();
  // Limit per address AND per email so one attacker can't lock a student out from everywhere.
  const byIp = rateLimit(`signin-ip:${await clientKey()}`, getEnv().SIGNIN_IP_LIMIT_PER_15MIN, 15 * 60 * 1000);
  const byEmail = rateLimit(`signin-email:${email}`, 8, 15 * 60 * 1000);
  if (!byIp.ok || !byEmail.ok) {
    return { error: `Too many sign-in attempts. Try again in ${Math.ceil(Math.max(byIp.retryAfterSeconds, byEmail.retryAfterSeconds) / 60)} minutes.`, values: { email: str(fd, "email") } };
  }
  const userId = await authenticate({ email, password: str(fd, "password") });
  if (!userId) return { error: "That email and password don't match.", values: { email: str(fd, "email") } };
  await startSession(userId);
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await assertSameOrigin();
  await endSession();
  redirect("/");
}
