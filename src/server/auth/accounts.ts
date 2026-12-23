import "server-only";
import { z } from "zod";
import { isSingleAccountMode } from "@/lib/env";
import { prisma } from "../db";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../password";
import { passwordContainsEmailLocalPart, signUpSchema } from "./sign-up-rules";

export const SIGNUP_DISABLED_MESSAGE = "Sign-ups are disabled. This deployment is limited to a single, pre-configured account.";

/**
 * Account registration and authentication for THIS app. These are the student's credentials for this
 * app only; a school password is never requested, accepted, or stored anywhere.
 *
 * signUpSchema and passwordContainsEmailLocalPart live in ./sign-up-rules (re-exported below for
 * existing callers) specifically because that module has no "../db" import — see its own comment.
 */

export { passwordContainsEmailLocalPart, signUpSchema };

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});

export type FieldErrors = Record<string, string[] | undefined>;

export type RegisterResult = { ok: true; userId: string } | { ok: false; message: string; fieldErrors?: FieldErrors };

export async function registerUser(raw: unknown): Promise<RegisterResult> {
  // Authoritative single-account-mode gate: checked here (not just in the "use server" action) so it holds
  // for every call path, and so it's directly integration-testable without a Next.js request context.
  if (isSingleAccountMode()) return { ok: false, message: SIGNUP_DISABLED_MESSAGE };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, message: "Please fix the highlighted fields.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const { email, password, displayName, studentLevel } = parsed.data;
  if (passwordContainsEmailLocalPart(email, password)) {
    return { ok: false, message: "Please fix the highlighted fields.", fieldErrors: { password: ["Don't use your email name in your password"] } };
  }
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    await burnPasswordCheck(password);
    return { ok: false, message: "We couldn't create that account. Try signing in instead.", fieldErrors: { email: ["That email may already be registered"] } };
  }
  const user = await prisma.user.create({
    data: { email, displayName, studentLevel, attested13Plus: true, passwordHash: await hashPassword(password) },
    select: { id: true },
  });
  return { ok: true, userId: user.id };
}

/** Returns the user id on success, null otherwise. Unknown emails cost the same time as wrong passwords. */
export async function authenticate(raw: unknown): Promise<string | null> {
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) return null;
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { id: true, passwordHash: true } });
  if (!user) {
    await burnPasswordCheck(parsed.data.password);
    return null;
  }
  return (await verifyPassword(parsed.data.password, user.passwordHash)) ? user.id : null;
}
