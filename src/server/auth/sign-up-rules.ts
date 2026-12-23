import { z } from "zod";

/**
 * Pure sign-up validation rules — deliberately has NO import of "../db" (or anything that does).
 * src/server/db.ts creates its shared PrismaClient at module-evaluation time and throws if
 * DATABASE_URL is unset, merely by being imported, regardless of whether the importer ever uses
 * it. Keeping these rules dependency-free means a module that only needs validation (like the
 * account-bootstrap CLI, which intentionally uses DIRECT_URL only — see
 * src/server/auth/account-bootstrap.ts) never transitively requires DATABASE_URL to be set too.
 *
 * src/server/auth/accounts.ts (registerUser/authenticate) imports and re-uses these same rules —
 * there is exactly one implementation, not two that could drift apart.
 */

const COMMON = new Set(["password", "password1", "password123", "1234567890", "qwertyuiop", "iloveyou12", "letmein123", "0123456789"]);

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "Enter your name").max(60, "That name is too long"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z
    .string()
    .min(10, "Use at least 10 characters")
    .max(128, "Use at most 128 characters")
    .refine((p) => !COMMON.has(p.toLowerCase()), "That password is too common"),
  studentLevel: z.enum(["HIGH_SCHOOL", "COLLEGE"], { message: "Choose high school or college" }),
  attested13Plus: z.literal(true, { message: "You must be 13 or older to create an account" }),
});

/** True when the password contains the account-name part of the email (case-insensitive). */
export function passwordContainsEmailLocalPart(email: string, password: string): boolean {
  const local = email.split("@")[0];
  return password.toLowerCase().includes(local?.toLowerCase() ?? " ") && (local?.length ?? 0) >= 4;
}
