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
