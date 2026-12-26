# Grade-engine reliability regression (December 25, 2026)

## Changes

- Drop-lowest subset optimization includes earned zero-point extra credit in its fixed numerator. For example, with 5/10, 90/100 and 10 bonus points, dropping 90/100 produces 150%, whereas dropping 5/10 yields 100%. The engine already counts the bonus and does not cap the estimate.
- The standalone final-exam calculator and completed-course pass check use unrounded thresholds, consistent with the assignment-score planner's conservative policy.
- Invalid standalone exam caps (negative, NaN, infinite) return an invalid-input warning.

## Reproduction

From a normal installed checkout:

```sh
npm run test:unit -- tests/unit/grades
```

The added regression test uses a fixed seed and an independent exhaustive oracle enumerating every legal subset for 500 generated groups (2–8 regular assignments; varying possible points, bonus, drop count, and optional never-drop entry). A mismatch is a group ratio differing by more than 1e-9.

| Measure | Before | After |
|---|---:|---:|
| Drop-lowest oracle mismatches | 119/500 | 0/500 |
| Targeted grade tests passing (including new tests) | 90/97 | 97/97 |

Measured using Node 24.24.0 and Vitest 5.0.1 with an isolated Vitest config targeting the grade tests and resolving the existing @ alias. A scoped strict TypeScript check of the grade modules and their tests also passed. No LMS, database, network or browser required. These are synthetic regression cases, not observed student outcomes or a claim of universal grade accuracy. The existing drop-highest approximation and LMS-specific grading policies are unchanged.

## Follow-up: input boundaries and weighted grading

A second regression pass added seven tests (six previously failing, one passing). The grade-engine suite now passes 104/104 (98/104 with the new tests against the preceding PR commit). A scoped strict TypeScript check also passed.

- Excused assignments cannot be revived by a what-if override, consistent with the LMS exclusion rule.
- Nonfinite targets are rejected (NaN and positive/negative infinity).
- Average projections deduplicate selected assignment IDs and cap each recommendation at the assignment's actual maximum, even for a fractional-point assignment.
- A fixed-seed independent weighted-course formula verifies 300 generated scenarios under both missing-as-zero and missing-as-ignored policies (600 comparisons), with excused and pending work excluded. All passed before and after.

These are pure engine checks, not live Canvas verification.

## Full-checkout verification

All 195 tracked files at the follow-up commit were retrieved and checked against GitHub blob hashes. Installed locked dependencies using `npm ci`. On Linux, Node 24.24.0, Vitest 5.1.2:

- `npm run test:unit`: 260/260 passed (12 files).
- `npm run test:integration`: 63/63 passed (7 files) on an isolated local PostgreSQL 18.4 database initialized with fictional test data. Startup required disabling Unix socket creation in this executor; no live database or credentials were used.
- `npm run build`: successful with a local placeholder database URL. `npm run typecheck` and `npm run lint`: exit 0.
- Playwright browser tests not rerun: Chromium download returned HTTP 403, and the supplied Chromium launcher pointed to a missing executable. No current e2e pass is claimed.
