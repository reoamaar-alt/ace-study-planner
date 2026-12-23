# Architecture

## Stack

Next.js 16 (App Router, React 19) · TypeScript (strict) · Tailwind CSS 4 · shadcn/ui-style components (Radix) ·
PostgreSQL · Prisma 7 (`pg` driver adapter) · Recharts 3 · Zod 4 · Vitest · Playwright.

Deviation from the suggested stack: **authentication is a small custom, database-backed session system**
instead of Auth.js. Auth.js v5 is still beta and its credentials provider forces stateless JWT sessions,
while this app wants server-revocable sessions (sign-out, account deletion, "disconnect"). The custom layer
is ~150 lines (`src/server/auth/*`, `src/server/password.ts`), uses scrypt, stores only the SHA-256 of the
session token, and is covered by tests. If SSO (Google/Microsoft) is added later, Auth.js can sit in front of
the same `Session` table.

## Layers

```
 Browser (React)                          Server (Node)                               External
 ─────────────────                        ─────────────────────────────────────       ──────────────
 Server Components ─ render ──────────▶   src/app/**  pages, actions, route handlers
 Client components (calculator, chart,       │ requireUser() on every page/action
   checklist) ← plain DTOs, no secrets       ▼
                                           src/server/repos/*   every query has userId in `where`
 Grade engine (pure TS) runs in the          │
   browser AND server                        ▼
                                           PostgreSQL (Prisma)   tokens stored as AES-GCM ciphertext
                                             ▲
                                           src/server/sync.ts ── LMSProvider ──▶  Canvas REST / OAuth2
                                                                   (adapter)      (MockProvider offline)
```

### 1. LMS provider abstraction (`src/lib/lms`)

`types.ts` defines **normalized models** (`Course`, `AssignmentGroup`, `Assignment`, `Submission`,
`CourseModule`, `SyllabusContent`, `StudentProfile`) and the interface:

```ts
interface LMSProvider {
  authorize(): Promise<void>;                 // ensure credentials are usable (refresh) or throw ProviderAuthError
  getCurrentUser(): Promise<StudentProfile>;
  getCourses(): Promise<Course[]>;
  getAssignmentGroups(courseId): Promise<AssignmentGroup[]>;   // added: weights/drop rules are needed by the engine
  getAssignments(courseId): Promise<Assignment[]>;
  getSubmissions(courseId): Promise<Submission[]>;
  getModules(courseId): Promise<CourseModule[]>;
  getSyllabus(courseId): Promise<SyllabusContent | null>;
  revoke(): Promise<void>;                    // best-effort revoke at the provider (used by disconnect)
}
```

The interactive OAuth redirect is intentionally *not* on the provider: it is a web concern
(`src/app/(app)/actions.ts` → `startCanvasAction`, `src/app/api/connect/canvas/callback/route.ts`).

Provider-specific code stays inside its folder:

| Provider | Files | Notes |
| --- | --- | --- |
| Canvas | `canvas/{types,mappers,client,oauth,provider}.ts` | Canvas JSON types never leave this folder; `mappers.ts` is pure |
| Mock | `mock/{fixtures,provider}.ts` | Same interface and sync path as a real LMS; fictional data |
| Infinite Campus | `infinite-campus/provider.ts` | Every method rejects with `ProviderNotAvailableError`; no assumed API |

**Adding a provider** = (1) implement `LMSProvider` in a new folder, (2) add a descriptor in `registry.ts`,
(3) add a case to `createProvider` in `src/server/lms/factory.ts` (the only place tokens are decrypted),
(4) add the OAuth entry route. The grade engine, database and UI do not change.

### 2. Grade engine (`src/lib/grades`)

Pure functions, no I/O, identical on server and client.

- `engine.ts` — `evaluate()` core: classifies each item (graded / hypothetical / missing / pending / excused /
  excluded), applies group drop rules, aggregates points-based or weighted, and returns the estimate **plus**
  warnings, plain-language assumptions, and a confidence level. Weighted math follows Canvas: groups without
  graded work are excluded and the remaining weights are rescaled (`denominator = min(100, Σ weights of groups with work)`).
- `drops.ts` — drop-lowest keeps the subset that **maximizes** the group ratio (Dinkelbach iteration), never drops
  everything, honours never-drop items. Drop-highest is approximate and flagged.
- `projection.ts` — projected final, best/worst bounds, required score on one assignment, required average over
  several, minimum to pass, impact ranking, and the unknown-weight final-exam formula.
  The solvers use **bisection** on the fact that the course grade is monotonically non-decreasing in any single
  score; this is exact for every course shape (drops, rescaled weights) rather than a closed form that only fits one.
  Required scores are **conservative**: the *unrounded* grade must reach the target and results are rounded **up** to 0.01.
- `timeline.ts` — reconstructed grade history and forward projection (expected / best / worst) for the chart.
- `rounding.ts` — half-up rounding robust to binary floating point; letter scales (Canvas default unless the
  school's own is available).

Every result carries `isEstimate: true`. The UI never renders one without the "≈ Estimate" treatment.

### 3. Study analysis (`src/lib/study`)

Rule-based, no AI/search API calls (this is distinct from the separate AI homework assistant in §3b — this
engine's topic checklist and resource links are pure local rules). `analyze.ts` reads only text the LMS already gave the student (title,
sanitized description, rubric, module and page **titles**, syllabus, the student's own past scores) and matches it
against a curated lexicon (`lexicon.ts`).

- **Stated** concepts: named in the assignment's own text (topic lists under headings like "Topics on the test", rubric, title).
- **Inferred** concepts: from the surrounding module, course-page titles, the syllabus, or the student's weaker past scores. Each carries the evidence sentence.
- `requirements` (what to submit) are kept separate from `concepts` (what to understand).
- `resources.ts` builds **structured search links** (YouTube, Khan Academy, OpenStax/Purdue OWL via site search,
  Wikipedia) from the concept label only, restricted to an allow-list of hosts, each with a "why this is relevant".
- Output types have no answer/solution fields, and the page always shows the academic-integrity notice.

### 3b. AI homework assistant (`src/lib/ai`, `src/server/ai`) — see AI_ASSISTANT.md

Same normalized-provider pattern as the LMS layer: `AIProvider` (`types.ts`) defines
`complete()`/`stream()`, `MockAIProvider` and `AnthropicAIProvider` both implement it, and
`factory.ts` picks one from `AI_PROVIDER`/`ANTHROPIC_API_KEY` env vars — nothing else in the app
needs to know which is active. `context.ts` builds a fenced, citable prompt from data loaded
through the same user-scoped repos as the rest of the app; `guardrails.ts` deterministically
blocks direct-answer requests before any provider is called. Quizzes/flashcards
(`server/ai/generate.ts`, `server/ai/study-tools.ts`) reuse the study-analysis engine's topic
extraction (§3) rather than duplicating it.

### 4. Data model (`prisma/schema.prisma`)

Every table holding user data carries `userId`. Synced LMS data hangs off `ProviderConnection` with
`ON DELETE CASCADE`, so disconnecting or deleting the account is a single delete that removes everything.
Tokens are stored only as ciphertext (`accessTokenEnc`, `refreshTokenEnc`).

### 5. Request flow & trust boundaries

1. `src/proxy.ts`: per-request nonce CSP; optimistic redirect for signed-out users.
2. Pages/actions call `requireUser()` (validates the session hash in the DB) and then only use `src/server/repos/*`,
   which take `userId` as a parameter and include it in every `where`.
3. Server → client data goes through plain view objects (`src/lib/view-types.ts`, `views.ts`). Token columns
   are never selected for these paths, and `server-only` makes importing server modules from a client component a build error.
4. LMS HTML is sanitized on ingest (`sync.ts`) and again on render (`SanitizedHtml`).

### 6. Sync

`syncConnection(userId, connectionId)` → provider → normalize → sanitize → upsert per course in a transaction →
prune what disappeared upstream → snapshot the official grade (≤ 1/day unless changed). Manual refresh is
rate-limited (60 s). Errors are mapped to friendly states (`NEEDS_REAUTH` / `ERROR`) and **previous data is kept**.

Every sync attempt (initial connect, manual "Sync now", or a scheduled sweep) goes through
`runTrackedSync()` (`src/server/sync-jobs.ts`), which wraps `syncConnection()` and records a durable
`SyncJob` row (queued → running → succeeded/failed, with course/assignment counts or a safe error
message) — this is what "last synchronized" and future sync-history UI read from.
`runScheduledSyncs()` is one sweep of every active, non-sample connection overdue for an automatic
refresh (default: not synced in ~6h), processed **one at a time**, never in parallel bursts against
a school's servers. In local development, run it with `npm run sync:worker` (single pass) or
`npm run sync:worker -- --watch` (loops every 15 minutes, for convenience on one machine only). This
script is explicitly a **dev-only stand-in**: production needs a real job runner — durable
queue/retry with backoff, horizontal-safe locking so two instances never sync the same connection
concurrently, and failure alerting — none of which a `setInterval` loop provides. Sync currently
runs inline within the request/script (fine for a handful of courses per user); a production
deployment should move `runTrackedSync()` calls into that real job runner rather than calling it
directly from request handlers.

### 7. Testing strategy

| Layer | Tooling | What is covered |
| --- | --- | --- |
| Unit | Vitest | Grade engine (weighted/points, empty, ungraded, missing, excused, drops, extra credit, impossible/achieved targets, finals at 0/20/100 %, rounding, incomplete data, randomized solver properties), study analysis, sanitizer (incl. mXSS vectors), Canvas mappers/client/OAuth (incl. PKCE) against a fake Canvas, AI guardrail/context/citation/mock-provider determinism |
| Integration | Vitest + real PostgreSQL | Cross-user access, token encryption & non-exposure, disconnect/delete cascade, OAuth state + PKCE verifier, sessions, sync, accounts, rate limiting, retention, AI chat isolation/guardrail/rate-limit, quiz/flashcard generation/grading/access-control |
| E2E | Playwright (Chromium desktop + Pixel 5) | Full student workflows, CSP, cookie flags, hostile-HTML neutralization, token non-leak across pages, mobile navigation and layout |
