import { ProviderAuthError, ProviderRateLimitError, ProviderUnavailableError } from "../types";

export type Params = Record<string, string | number | boolean | string[] | undefined>;

export interface CanvasClientOptions {
  /** e.g. https://myschool.instructure.com (already validated). */
  baseUrl: string;
  getAccessToken: () => string;
  /** Called once after a 401; returns a fresh access token or throws ProviderAuthError. */
  refresh?: () => Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const MAX_PAGES = 50;

/**
 * Minimal Canvas REST client with the safety properties the integration needs:
 *  - The bearer token is only ever sent to the configured Canvas origin. Pagination `Link: rel=next`
 *    URLs pointing anywhere else are rejected, so a malicious response can't exfiltrate the token.
 *  - One transparent refresh after 401, then a clear "reconnect" error.
 *  - Rate-limit (403 "Rate Limit Exceeded"/429) and 5xx are mapped to friendly typed errors.
 *  - Every request has a timeout. The token is never logged or included in error messages.
 */
export class CanvasClient {
  private readonly base: URL;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: CanvasClientOptions) {
    this.base = new URL(opts.baseUrl);
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private url(path: string, params?: Params): URL {
    const u = new URL(path, this.base);
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v === undefined) continue;
      if (Array.isArray(v)) for (const item of v) u.searchParams.append(`${k}[]`, item);
      else u.searchParams.set(k, String(v));
    }
    return u;
  }

  private async send(url: URL, token: string): Promise<Response> {
    if (url.origin !== this.base.origin) throw new ProviderUnavailableError("Refusing to contact an unexpected host.");
    try {
      return await this.fetchImpl(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        redirect: "manual", // never follow a redirect with the token attached
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000),
        cache: "no-store",
      });
    } catch {
      throw new ProviderUnavailableError();
    }
  }

  private async request(url: URL): Promise<Response> {
    let res = await this.send(url, this.opts.getAccessToken());
    if (res.status === 401 && this.opts.refresh) {
      const fresh = await this.opts.refresh();
      res = await this.send(url, fresh);
    }
    if (res.status >= 500) {
      res = await this.send(url, this.opts.getAccessToken()); // one retry for transient errors
    }
    if (res.status === 401) throw new ProviderAuthError();
    if (res.status === 429) throw new ProviderRateLimitError();
    if (res.status === 403) {
      const text = await res.clone().text().catch(() => "");
      if (/rate limit/i.test(text)) throw new ProviderRateLimitError();
      throw new CanvasForbiddenError();
    }
    if (res.status === 404) throw new CanvasNotFoundError();
    if (res.status >= 300 && res.status < 400) throw new ProviderUnavailableError("The school system redirected unexpectedly.");
    if (!res.ok) throw new ProviderUnavailableError();
    return res;
  }

  async get<T>(path: string, params?: Params): Promise<T> {
    const res = await this.request(this.url(path, params));
    try {
      return (await res.json()) as T;
    } catch {
      throw new ProviderUnavailableError("The school system returned an unreadable response.");
    }
  }

  /** Fetches every page of a list endpoint. */
  async list<T>(path: string, params?: Params): Promise<T[]> {
    const out: T[] = [];
    let next: URL | null = this.url(path, { per_page: 100, ...params });
    for (let page = 0; next && page < MAX_PAGES; page++) {
      const res = await this.request(next);
      const body = (await res.json().catch(() => {
        throw new ProviderUnavailableError("The school system returned an unreadable response.");
      })) as unknown;
      if (!Array.isArray(body)) throw new ProviderUnavailableError("The school system returned an unexpected response.");
      out.push(...(body as T[]));
      next = parseNextLink(res.headers.get("link"), this.base);
    }
    return out;
  }
}

/** Access to a resource is denied or the feature is disabled for this course (non-fatal for optional data). */
export class CanvasForbiddenError extends Error {
  constructor() {
    super("Canvas denied access to this resource.");
    this.name = "CanvasForbiddenError";
  }
}
export class CanvasNotFoundError extends Error {
  constructor() {
    super("Canvas does not have this resource.");
    this.name = "CanvasNotFoundError";
  }
}

/** Extracts rel="next" from a Link header. Returns null for other origins. */
export function parseNextLink(header: string | null, base: URL): URL | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="?next"?/i);
    if (m?.[1]) {
      try {
        const u = new URL(m[1], base);
        if (u.origin !== base.origin) throw new ProviderUnavailableError("Refusing to follow a link to another host.");
        return u;
      } catch (e) {
        if (e instanceof ProviderUnavailableError) throw e;
        return null;
      }
    }
  }
  return null;
}
