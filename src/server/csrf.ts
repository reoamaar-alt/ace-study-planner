import "server-only";
import { headers } from "next/headers";

/**
 * Defence-in-depth CSRF check for mutating actions. Next.js already refuses cross-origin Server
 * Action calls and our session cookie is SameSite=Lax; this additionally requires that a present
 * Origin header matches the host that served the request.
 */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // same-origin form posts from some clients omit it; SameSite=Lax still applies
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!isSameOrigin(h.get("origin"), host)) throw new Error("Cross-origin request blocked");
}

/** Best-effort client address for rate limiting (only trustworthy behind a proxy that sets it). */
export async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}
