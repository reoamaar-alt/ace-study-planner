# Known limitations

## Integration
- **Canvas has not been run against a real instance.** It is tested against a fake Canvas server only. Expect small
  differences (scope names, response fields) on first live contact. See CANVAS_INTEGRATION.md → "Verifying against a real Canvas".
- One Canvas client ID/secret pair per deployment; no per-school credentials yet.
- The school's custom **grading scale** and **late/missing policies** are not fetched; Canvas' default letter scale is used and estimates can differ from official grades (the app measures and explains the gap).
- Infinite Campus, Google Classroom, Schoology, Blackboard and PowerSchool are **not implemented**. Infinite Campus is a disabled placeholder because no universal public student API is known to exist.
- Course pages, files, discussions and quiz *questions* are deliberately **not** read; topics come from titles, instructions, rubrics, module/page titles and the syllabus only.

## AI homework assistant (see AI_ASSISTANT.md for full detail)
- **The real (Anthropic) provider has not been exercised against a live API key** in this environment — only the
  deterministic mock provider has been tested. Demo mode is the default and is clearly labelled ("Demo AI") wherever
  a reply appears.
- Chat replies are not streamed to the UI yet; the panel waits for the full reply (provider `stream()` exists but
  isn't wired into `sendChatMessage()`/the chat component yet).
- Short-answer quiz questions are graded by exact string match against the topic label — intentionally approximate;
  the UI tells the student to self-grade those.
- No embeddings/vector search; context is assembled directly from the small set of rows for the course/assignment in
  view. If that changes, this file and AI_ASSISTANT.md must document what's embedded, where, and how it's deleted.
- Rate limiting for chat/generation shares the same in-memory, per-process limiter as the rest of the app (see
  "Rate limiting is per-process" below) — the same caveat about multi-instance deployments applies.
- The academic-integrity guardrail is a heuristic (regex-based). It is deliberately conservative and checked before
  every model call, but a determined student can still phrase a request to slip past it; it is a safety rail, not a
  guarantee, and does not replace an instructor's own academic-integrity process.

## Grade calculations
- Everything is an **estimate**. Hidden/muted assignments, curved grades, weighted late penalties, per-assignment extra-credit flags and "drop highest" tie-breaking are not visible or only approximated.
- Missing work counts as 0 by default (toggle available); schools that ignore it will see a gap that the UI flags.
- Grade history is **reconstructed** from today's scores and their graded/due dates; it does not reflect regrades or policy changes. Official history exists only from the moment the student first synced.
- The 100% and 0% endpoint scenarios are called best/worst cases only when supported by the modeled drop rules. Unequal-point drops in points courses, or unequal-point drop-highest in weighted courses, can make the overall grade decrease when a score rises. Required-score solvers and guaranteed ranges are conservatively disabled for affected work; explicit what-if scenarios still work. Undated open work is only included in the final projection point.
- Only one assignment or a uniform percentage across assignments is solved for; there is no multi-variable optimizer.

## Study analysis
- Topic extraction uses a curated lexicon (~70 topics across math, science, history, English, CS, economics, psychology) plus the teacher's own lists; unfamiliar subjects will yield few or no suggestions (the UI says so instead of inventing content).
- Resource links are search links (YouTube, Khan Academy, OpenStax/Purdue OWL via a site-restricted web search, Wikipedia), not curated lessons; quality depends on those sites' search results.

## Product / engineering
- **Time zones:** due dates are shown in the viewer's local time after hydration; the server-rendered fallback and the "days remaining" on the server use UTC calendar days. A stored per-user time zone would remove the ambiguity.
- **Sync runs inline** when triggered (request or the `npm run sync:worker` dev script), fine for a handful of courses. `SyncJob` rows now record every attempt (see ARCHITECTURE.md §6), but there is still no durable retry/backoff queue or multi-instance locking — a real deployment needs a real job runner, not the dev script.
- **Rate limiting is per-process** (in-memory); use a shared store across instances.
- No email verification, password reset, MFA or SSO. A forgotten password currently means creating a new account or an admin DB fix.
- No audit log, no admin console, no parental/guardian flow, no notifications.
- **`SINGLE_ACCOUNT_MODE` is a narrow, opt-in single-account restriction** — a one-account allow-list and a hard-off AI switch, not a general invite/waitlist
  or multi-tenant admin system. It should not be mistaken for broader access-control infrastructure.
- Pages that call `notFound()` return HTTP 200 with the not-found UI (Next streams the shell first); no data is exposed, but monitoring should not rely on 404 counts.
- Accessibility: built for WCAG 2.1 AA (labels, focus, contrast tokens, reduced motion, table alternative for the chart, keyboard chart navigation) and checked by automated/e2e assertions, but **no formal audit or screen-reader test pass** has been done.
- Sample-data dates are relative to "today", so the sample courses always look "current".
- Windows-on-ARM development needs an extra step for the local PostgreSQL helper (see README).
- **`npm audit`** reported 4 high-severity advisories on 2026-12-22, all from the Prisma CLI's dependencies (`effect` and a MySQL driver this PostgreSQL app does not use). The automatic fix is a major-version change to a Prisma 8 release candidate, so it has not been applied.
