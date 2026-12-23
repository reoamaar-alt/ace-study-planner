/**
 * Small in-memory fixed-window limiter. It protects sign-in/sign-up and sync from brute force and
 * accidental hammering on ONE server instance. In a multi-instance deployment, replace the Map with
 * a shared store (Redis/Upstash) — see docs/PRIVACY_SECURITY.md.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface LimitResult {
  ok: boolean;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): LimitResult {
  if (buckets.size > 10_000) for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterSeconds: 0 };
  }
  b.count++;
  return b.count > limit ? { ok: false, retryAfterSeconds: Math.ceil((b.resetAt - now) / 1000) } : { ok: true, retryAfterSeconds: 0 };
}

export function resetRateLimits() {
  buckets.clear();
}
