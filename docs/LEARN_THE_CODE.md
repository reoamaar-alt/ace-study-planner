# Learn Ace's grade engine

Start with `src/lib/grades/types.ts`: the TypeScript interfaces are like C++ structs describing assignments, groups, courses and results. Then read `engine.ts` in this order: classify each assignment, create counted entries, apply per-group drop rules, aggregate scores. Read `drops.ts` and `projection.ts` after that.

## Try these exercises
1. A student earns 8/10 and 40/50. Calculate 48/60 = 80% by hand. Find the equivalent summations in `evaluate`. Add a missing 10-point assignment, then compare zero and ignore policies (48/70 vs 48/60).
2. A homework group (60% weight) earns 40/50 and an exam group (40%) earns 90/100. Predict 84%. Change one group weight and predict the outcome before running a new test.
3. In `applyDrops`, reproduce the 5/10, 90/100 and 10 bonus point example in the grade reliability report. Explain why a lower individual percentage is not necessarily the best assignment to drop when denominators differ.
4. In `requiredScoreForTarget`, explain bisection as a loop repeatedly narrowing a score range. Write a small C++ function using `while` to solve a monotonic linear grade formula; compare it with the TypeScript algorithm.
5. Calculate the unequal-point drop counterexample in the reliability report by hand. Explain why changing a denominator can invalidate bisection even when a group’s ratio rises. Locate `hasNonMonotonicDropRisk` and explain why the UI refuses to guarantee a range.
6. Write a new Vitest case for a missing/excused/weighted edge condition; run `npm run test:unit -- tests/unit/grades`.

## Teach-back
Explain, without reading a prepared answer, the difference between points and weighted grades; why an excused assignment contributes neither numerator nor denominator; why the required score is rounded up; and why estimates can differ from the LMS. Show an example, a passing test, and one limitation (drop-highest approximation or unknown grading policies).

The implementation was AI-assisted. These exercises are a learning plan; completion and understanding must be demonstrated by the student, not inferred from repository ownership.
