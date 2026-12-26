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

## Follow-up: non-monotonic drop rules

A score increase need not increase the *overall* grade when drop rules change which possible points are retained. Two deterministic failures:

- Points course: group A keeps one of 0.9/1 and a pending 100-point item; group B has 100/100. With the pending score at zero, the course is 100.9/101 ≈ 99.90%; at 91/100 the pending item replaces the 1-point entry and the course falls to 191/200 = 95.5%. A 99.5% target was incorrectly reported as secured.
- Weighted course: a 50/100 score, 10-point pending item, and 10 pure bonus points, drop highest. A pending score of 4 yields 140%, while a perfect pending score yields 60%. The previous endpoint solver called a 120% target no-effect despite the intermediate result.

The solver now checks a conservative sufficient condition for its bisection assumption. In a points course with unequal eligible point values and a drop rule, or a weighted course with unequal eligible points and drop highest, it refuses to label a target secured/impossible/no-effect when the changing work is in the affected group. This also suppresses the guaranteed range, chart band and impact ranking for those cases and retains explicit scenario evaluation. Equal-point drops, weighted drop-lowest alone, and unrelated groups still support solving. Some safe special cases may be conservatively excluded; this is not a general non-monotonic optimizer.

Reproduce with `npm run test:unit -- tests/unit/grades/projection-drop-safety.test.ts`. The first five regression cases passed 1/5 against the previous PR head and 5/5 after the fix; an additional weighted-fallback case was added after that baseline run, and all six pass. The existing deterministic solver property test now samples 500 courses rather than 250, retaining its minimum 40 verified achievable cases while excluding unsupported shapes.

### Verification

On Linux, Node 24.24.0, Vitest 5.1.2, using exact tracked PR source and installed locked dependencies:
- `npm run test:unit`: 266/266 (13 files).
- `npm run test:integration`: 63/63 (7 files) against an isolated local PostgreSQL 18.4 test database.
- `npm run typecheck`, `npm run lint` and `npm run build`: exit 0.
- Browser executable still unavailable in this executor; interactive browser tests and usability checks remain pending. No production deployment, live Canvas or student testing occurred.

## Privacy and local production-server follow-up

The JSON export omitted saved Ask Ace conversations, quiz attempts/questions and flashcard review progress, although Settings offered a data download. Added an integration test against the exact prior PR head (`848b518`): 0/1 passed before, 1/1 after. It uses two fictional accounts and includes intentionally inconsistent child rows to verify owner filtering at each nested query. The export now includes these study records and AI usage counts, with quiz answer keys/explanations, credentials, sessions, OAuth state and internal diagnostics explicitly excluded. The existing credential-exclusion regression still passes.

On Node 24.24.0, Vitest 5.1.2 and isolated PostgreSQL 18.4: 266/266 unit tests, 64/64 integration tests (8 files), lint/typecheck and production build passed. See [HTTP smoke](HTTP_SMOKE.md) for seven additional local production-server workflow checks. These exercise rendered HTML and real authenticated routes, not browser hydration, keyboard/mobile interaction, or real student feedback.
