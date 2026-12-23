import { z } from "zod";
import { ProviderAuthError, ProviderUnavailableError } from "../types";

/**
 * Canvas OAuth2 (authorization-code grant): the student signs in on THEIR SCHOOL'S Canvas page and
 * approves read-only access. This app receives an authorization code, never a password.
 * Docs: https://canvas.instructure.com/doc/api/file.oauth.html
 */

/**
 * Read-only scopes requested (enforced when the developer key has "Enforce Scopes" enabled).
 * This list is audited against every actual Canvas HTTP call in src/lib/lms/canvas/provider.ts —
 * see docs/CANVAS_INTEGRATION.md. Notably: `url:GET|/api/v1/courses/:id` (the single-course
 * endpoint) is intentionally NOT requested — the code only ever calls the list endpoint
 * (`GET /api/v1/courses`, which also returns syllabus_body via `include[]`), so a scope for the
 * singular endpoint would be unused. Module/page titles come from `GET .../modules?include[]=items`,
 * not a separate Pages API call, so no additional scope is needed for those either.
 */
export const CANVAS_SCOPES = [
  "url:GET|/api/v1/users/:user_id/profile",
  "url:GET|/api/v1/courses",
  "url:GET|/api/v1/courses/:course_id/assignment_groups",
  "url:GET|/api/v1/courses/:course_id/assignments",
  "url:GET|/api/v1/courses/:course_id/students/submissions",
  "url:GET|/api/v1/courses/:course_id/modules",
] as const;

export class InvalidCanvasHostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidCanvasHostError";
  }
}

const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Turns whatever a student typed ("myschool.instructure.com", "https://myschool.instructure.com/login")
 * into a safe https origin, or throws. This is the SSRF/phishing gate: the server will later send
 * requests to this host, so it must be an explicitly allowed Canvas host.
 *  - https only, no credentials/ports/paths, real DNS name (no IPs, no localhost)
 *  - must match CANVAS_ALLOWED_HOSTS when set, otherwise must be under instructure.com
 */
export function normalizeCanvasHost(input: string, allowedHosts: string[] = []): string {
  const raw = input.trim().toLowerCase();
  if (!raw) throw new InvalidCanvasHostError("Enter your school's Canvas address, like myschool.instructure.com.");
  let url: URL;
  try {
    url = new URL(raw.includes("://") ? raw : `https://${raw}`);
  } catch {
    throw new InvalidCanvasHostError("That doesn't look like a web address.");
  }
  if (url.protocol !== "https:") throw new InvalidCanvasHostError("Canvas addresses must use https.");
  if (url.username || url.password) throw new InvalidCanvasHostError("Remove any username or password from the address.");
  if (url.port) throw new InvalidCanvasHostError("Custom ports aren't supported.");
  const host = url.hostname;
  if (!HOST_RE.test(host) || /^\d+(\.\d+){3}$/.test(host)) throw new InvalidCanvasHostError("That doesn't look like a Canvas address.");
  const allowed = allowedHosts.length > 0 ? allowedHosts.includes(host) : host === "instructure.com" || host.endsWith(".instructure.com");
  if (!allowed) {
    throw new InvalidCanvasHostError(
      allowedHosts.length > 0
        ? "That school isn't enabled for this app yet. Ask your school or the app administrator."
        : "Only *.instructure.com Canvas addresses are enabled. Ask the app administrator to add your school.",
    );
  }
  return `https://${host}`;
}

export function buildAuthorizeUrl(p: { baseUrl: string; clientId: string; redirectUri: string; state: string; scopes?: readonly string[]; codeChallenge?: string }): string {
  const u = new URL("/login/oauth2/auth", p.baseUrl);
  u.searchParams.set("client_id", p.clientId);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", p.redirectUri);
  u.searchParams.set("state", p.state);
  u.searchParams.set("scope", (p.scopes ?? CANVAS_SCOPES).join(" "));
  // PKCE (RFC 7636) on top of the client secret Canvas already requires — see pkce.ts. Canvas
  // supports S256 on developer keys that have it enabled; harmless to send otherwise.
  if (p.codeChallenge) {
    u.searchParams.set("code_challenge", p.codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  return u.toString();
}

const tokenSchema = z.object({
  access_token: z.string().min(10),
  token_type: z.string().optional(),
  refresh_token: z.string().min(10).optional(),
  expires_in: z.number().positive().optional(),
  user: z.object({ id: z.union([z.number(), z.string()]), name: z.string().optional() }).optional(),
});

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  externalUserId?: string;
}

async function postToken(baseUrl: string, body: Record<string, string>, fetchImpl: typeof fetch): Promise<z.infer<typeof tokenSchema>> {
  let res: Response;
  try {
    res = await fetchImpl(new URL("/login/oauth2/token", baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(body),
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new ProviderUnavailableError();
  }
  if (res.status === 400 || res.status === 401) throw new ProviderAuthError("Canvas did not accept the authorization. Please try connecting again.");
  if (!res.ok) throw new ProviderUnavailableError();
  const parsed = tokenSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ProviderUnavailableError("Canvas returned an unexpected token response.");
  return parsed.data;
}

const toSet = (t: z.infer<typeof tokenSchema>, now: Date): TokenSet => ({
  accessToken: t.access_token,
  refreshToken: t.refresh_token,
  expiresAt: t.expires_in ? new Date(now.getTime() + t.expires_in * 1000) : undefined,
  externalUserId: t.user ? String(t.user.id) : undefined,
});

export async function exchangeCode(p: {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  code: string;
  codeVerifier?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
}): Promise<TokenSet> {
  const body: Record<string, string> = { grant_type: "authorization_code", client_id: p.clientId, client_secret: p.clientSecret, redirect_uri: p.redirectUri, code: p.code };
  if (p.codeVerifier) body.code_verifier = p.codeVerifier;
  const t = await postToken(p.baseUrl, body, p.fetchImpl ?? fetch);
  return toSet(t, p.now ?? new Date());
}

export async function refreshAccessToken(p: { baseUrl: string; clientId: string; clientSecret: string; refreshToken: string; fetchImpl?: typeof fetch; now?: Date }): Promise<TokenSet> {
  const t = await postToken(
    p.baseUrl,
    { grant_type: "refresh_token", client_id: p.clientId, client_secret: p.clientSecret, refresh_token: p.refreshToken },
    p.fetchImpl ?? fetch,
  );
  // Canvas keeps the same refresh token; carry it forward when the response omits it.
  return { ...toSet(t, p.now ?? new Date()), refreshToken: t.refresh_token ?? p.refreshToken };
}

/** Best-effort revocation of the access token at Canvas (DELETE /login/oauth2/token). */
export async function revokeToken(p: { baseUrl: string; accessToken: string; fetchImpl?: typeof fetch }): Promise<boolean> {
  try {
    const res = await (p.fetchImpl ?? fetch)(new URL("/login/oauth2/token", p.baseUrl), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${p.accessToken}` },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
