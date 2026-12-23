import { createHash, randomBytes } from "node:crypto";

/**
 * PKCE (RFC 7636), used as defence-in-depth alongside the confidential-client secret Canvas already
 * requires: even if an authorization code were intercepted, it can't be redeemed without the verifier
 * this server generated and never exposed to the browser.
 */

const base64url = (buf: Buffer) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function generateCodeVerifier(): string {
  return base64url(randomBytes(32));
}

export function codeChallengeFor(verifier: string): string {
  return base64url(createHash("sha256").update(verifier).digest());
}
