import { z } from "zod";

/**
 * Validated server environment. Read lazily so importing this module never throws at build time;
 * the first server-side use fails fast with a readable message instead of a cryptic crash later.
 */
const keySchema = z
  .string()
  .min(1, "is required")
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 random bytes, base64-encoded");

const emptyToUndefined = (v: string | undefined) => (v ? v : undefined);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url().default("http://localhost:3000"),
  TOKEN_ENCRYPTION_KEY: keySchema,
  TOKEN_ENCRYPTION_KEY_PREVIOUS: z
    .string()
    .optional()
    .transform(emptyToUndefined)
    .refine((v) => v === undefined || Buffer.from(v, "base64").length === 32, "must be 32 random bytes, base64-encoded"),
  // Per-address rate limits for account endpoints (defaults are deliberately strict).
  SIGNUP_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(8),
  SIGNIN_IP_LIMIT_PER_15MIN: z.coerce.number().int().min(1).default(30),
  CANVAS_CLIENT_ID: z.string().optional().transform(emptyToUndefined),
  CANVAS_CLIENT_SECRET: z.string().optional().transform(emptyToUndefined),
  CANVAS_ALLOWED_HOSTS: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
    ),
  // ---- Single-account mode (single-account restriction) -------------------------------------------------
  // When true: sign-up is disabled entirely, Canvas connection is refused for every account except
  // SINGLE_ACCOUNT_EMAIL, and the AI assistant is forced to the mock provider regardless of AI_PROVIDER
  // /ANTHROPIC_API_KEY — see docs/PRIVACY_SECURITY.md. Off (false) is the normal multi-account app.
  SINGLE_ACCOUNT_MODE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  SINGLE_ACCOUNT_EMAIL: z.string().optional().transform(emptyToUndefined),
  // Days after a course's own end date before it's purged by the retention job. Lower it
  // for deployments that should keep less data than the 365-day default.
  COURSE_RETENTION_DAYS: z.coerce.number().int().min(1).default(365),
  // ---- AI assistant ----------------------------------------------------------------------------
  // "mock" (default) needs no key and is fully deterministic/testable. "anthropic" requires
  // ANTHROPIC_API_KEY. Never set a real key in a committed file — see .env.example.
  AI_PROVIDER: z.enum(["mock", "anthropic"]).default("mock"),
  ANTHROPIC_API_KEY: z.string().optional().transform(emptyToUndefined),
  AI_MODEL: z.string().optional().transform(emptyToUndefined),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(4000).default(900),
  AI_CHAT_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(60),
  AI_GENERATION_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(20),
  AI_MAX_MESSAGE_CHARS: z.coerce.number().int().min(100).default(4000),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration (see .env.example):\n${problems}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests that change process.env between cases. */
export function resetEnvCache() {
  cached = undefined;
}

export function isCanvasConfigured(): boolean {
  const e = getEnv();
  return Boolean(e.CANVAS_CLIENT_ID && e.CANVAS_CLIENT_SECRET);
}

/** True when a real AI provider (not the mock) is configured and ready to use. Always false in single-account mode. */
export function isRealAIConfigured(): boolean {
  const e = getEnv();
  if (e.SINGLE_ACCOUNT_MODE) return false; // single-account mode: no Canvas-derived data may reach an external AI provider
  return e.AI_PROVIDER === "anthropic" && Boolean(e.ANTHROPIC_API_KEY);
}

export function isSingleAccountMode(): boolean {
  return getEnv().SINGLE_ACCOUNT_MODE;
}

/** True when sign-up/Canvas-connect should be allowed for this email. Outside single-account mode, always true. */
export function isAllowedAccount(email: string): boolean {
  const e = getEnv();
  if (!e.SINGLE_ACCOUNT_MODE) return true;
  return Boolean(e.SINGLE_ACCOUNT_EMAIL) && email.trim().toLowerCase() === e.SINGLE_ACCOUNT_EMAIL!.toLowerCase();
}

export function isSecureOrigin(): boolean {
  return getEnv().APP_URL.startsWith("https://");
}
