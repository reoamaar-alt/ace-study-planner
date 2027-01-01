# Responsive polish checkpoint — 2026-12-26

This is a preparation step for the sample-only student pilot, not a certified mobile release or evidence of student adoption. Ace is a responsive web app, not an App Store or Play Store native app.

## Changes
- Compact signed-in header below the laptop breakpoint: connect/reconnect, refresh, Ask Ace, theme and account actions stay visible with accessible names. Header actions target 44 CSS pixels; full text labels return on larger displays.
- Public header can wrap rather than force horizontal scrolling; tablet sidebar is narrower; content reserves space for mobile navigation and bottom safe area.
- Chat panel close/send controls, composer sizing, long message wrapping and scroll containment; short confirmation dialogs can scroll instead of clipping.
- Corrected three light-mode semantic colors, without changing the grade engine or AI logic.

## Measured baseline vs after
Standard relative-luminance contrast ratio, opaque hex token pairs, 4.5:1 target for normal text.

| Pair | Before | After |
| --- | ---: | ---: |
| success / success-soft | 3.70 | 5.62 |
| warning / warning-soft | 3.78 | 5.51 |
| destructive / danger-soft | 3.70 | 5.26 |
| destructive-foreground / destructive | 4.36 | 6.20 |

The new regression test resolves CSS variable aliases and checks 14 semantic pairings in each theme. With original colors substituted, 24/28 passed and 4 failed; with updated colors, 28/28 passed. This tests opaque color tokens only, not every rendered component, opacity, focus state, color-vision distinction or full WCAG compliance.

## Reproduce
Use locked dependencies, a fictional sample school and a disposable local database. See [HTTP smoke setup](HTTP_SMOKE.md). On Linux / Node 24.24.0 with Next 16.4.6 and isolated PostgreSQL 18.4:

- `npm run test:unit`: 294/294 passed (previously 266).
- `npm run test:integration`: 64/64 passed with TEST_DATABASE_URL set to isolated database.
- `npm run typecheck`, `npm run lint`, `npm run build`: passed.
- `ACE_SMOKE_CONFIRMED_TEST_SERVER=1 node tests/http/student-smoke.mjs` against loopback production build: 7/7 checkpoints passed.
- `npx playwright test --list`: 67 browser cases discovered, including two new responsive cases. The Chromium binary is absent and the earlier download was blocked; **no browser tests were executed for this checkpoint**.

On a browser-capable machine with local test configuration:

```sh
npx playwright install chromium
npm run build
npx playwright test responsive.mobile.spec.ts responsive.spec.ts
npm run test:e2e
```

The new tests exercise 320px portrait, 640×320 landscape, and 768/1024/1440px wide layouts. The existing Pixel 5 suite remains useful.

## Release gate
- Run the browser suite and fix any regressions. Inspect screenshots at narrow phone, tablet and laptop widths in light/dark settings; manually verify zoom, keyboard navigation, focus, virtual keyboard and screen-reader labeling.
- Test real iOS Safari and Android Chrome on device; desktop Chrome plus Firefox/Safari where available. Verify grade entry, calculator, course/plan, Ask Ace, account settings and sample connection, including error/empty states.
- Proceed only with the approved [sample-only pilot](STUDENT_PILOT.md); no real-school credentials or deployment are authorized by this checkpoint. Record actual feedback and retest fixes.


## Independent browser review and follow-up (2026-12-26)

Amaar supplied a summary of Claude Code's independent review of commit `ad949e7` on Windows ARM. The reviewer reported 65/67 Playwright passes, reproducing 6px document overflow on signup/connect and 69px overflow on dashboard/courses at 320px, with Ask Ace controls offscreen. The assignment-scoped chat test was flaky. The review also reported hidden sync errors on compact headers, offline chat failure, misleading >100% weighted-calculator messaging, contrast and keyboard scrolling issues. The full 20-finding report and 303 screenshots have **not** been inspected by the engineering executor.

Follow-up changes:
- Shrinkable grid/card/alert tracks and wrapping labels, compact single-column course/connect layouts and narrower card padding; preserve visible grade/status text instead of clipping the document. Sheet width remains bounded to the dynamic viewport. Settings destructive controls can wrap.
- Visible compact sync failure/reconnect warning; retain normal desktop status. More reliable scoped chat test waits for assignment navigation.
- Catch chat transport errors and restore unsent draft; warn that delivery is uncertain and a retry may duplicate it. Handle load/clear failures without unmounting the panel.
- Explicit secondary foreground for planner result banners, keyboard-focusable grade table scroll region, and caution when weight total exceeds 100%. Grade engine unchanged.
- Pin Windows ARM optional binary to locked PostgreSQL 18.4.0-beta.17; explicit UTF8 and C locale on **new** development clusters only. Existing clusters untouched; C locale uses deterministic byte-wise collation.

Local follow-up: 294/294 unit, 64/64 integration, build, typecheck, lint, 7/7 HTTP smoke checks passed. Fresh development cluster initialized with the new flags; direct loopback PostgreSQL start (Unix sockets restricted in this executor) confirmed UTF8 and exact mixed Urdu/Japanese/accented/emoji text round trip. Windows setup itself was not retested. 69 browser cases discovered after adding offline-send and weight-warning cases and extending mobile tests. Chromium still absent here; **whether the reported visual issues are resolved and all 69 tests pass is pending independent rerun**. Re-run the original audit at the five widths and both themes, attach before/after screenshots and actual test results; inspect the full findings report to identify remaining work. No merge, deployment or pilot recruitment.


## Independent re-review and weighted-calculator correction (2026-12-31)

Amaar supplied the re-review summary for `95a5e14`: 69/69 Playwright tests passed, 55/55 repeat checks, 358/358 Vitest checks, and 290 responsive states audited. Nine of the original 20 findings were reported fixed, three partly fixed, eight not fixed. The only reported document overflow was 5px on an assignment page at 768px; real phones, Safari/Firefox, screen readers, Canvas, live AI and production were not tested. The full HTML report and screenshots have not been inspected here. Remaining reported usability work includes assignment overflow, off-screen grade column, 200% text/account button, account menu, signup age checkbox, calculator validation outside the weighted tab, Refresh label, touch targets and cosmetic details.

The reviewer found a real grading correctness issue in the manual calculator: group weights 40/60/30 and scores 100/100/0 displayed 100% because the engine capped the denominator at 100. This is intentional for the existing LMS extra-credit convention (see the existing extra-credit regression), but contradicted the manual calculator's normalized-estimate wording. The correction adds an explicit `weightPolicy: "normalize"` option, selected only by the manual weighted calculator. It divides by the sum of **graded positive** weights, includes a recorded zero score, excludes ungraded and zero-weight categories, and produces no grade when all weights are zero. Imported-course calculations retain their previous LMS convention. Manual negative/invalid weights, a score with blank weight, and invalid/negative scores now suppress the estimate; above-100 category scores remain possible for extra credit.

| Synthetic manual case | Before | After |
| --- | ---: | ---: |
| 40/60/30, scores 100/100/0 | 100% | 76.92% |
| 40/60/30, scores 90/90/90 | 117% | 90% |
| 100/10, scores 100/100 | 110% | 100% |
| 0/0, scores 100/0 | 50% (points fallback) | No grade |

Local reproduction used the real engine and these exact inputs before/after, then four deterministic unit regression cases and expanded the existing weighted-calculator Playwright case (including negative/all-zero weights). Full unit suite 298/298 (up from 294), isolated database integration 64/64, typecheck, lint, production build and seven local HTTP smoke checks passed. `npx playwright test --list` discovered 69 cases; browser download failed, so the amended browser case and full suite still require independent rerun. Run `npm run test:unit -- tests/unit/grades/engine.test.ts` and `npx playwright test redesign.spec.ts -g "weighted calculator"`, then `npm run test:e2e`. No merge, deployment or recruitment. This is not a claim of full device/accessibility readiness.


## Independent weighted re-review and manual-input follow-up (2026-12-31)

Amaar supplied Claude Code's review of `2c76b42`: 69/69 Playwright, 298/298 unit, 64/64 integration, clean build/typecheck/lint, and 200 random weighted inputs matched an independent calculation. The reviewer confirmed 76.92%, 90%, 80% for the over-weighted examples, no grade for zero weights, invalid-input suppression, and no calculator overflow/axe violations at 320/393/768/1024/1440px in light and dark. These are reviewer-reported results, not locally repeated browser tests. The full responsive audit and other findings were not rechecked.

Two additional manual input issues were reproduced or identified from the source: raw floating-point weight totals such as 33.3 × 3 display 99.89999999999999%, and the simple-points tab accepts negative scores or silently converts a blank existing score to zero. Manual inputs now share a pure, non-negative decimal parser; malformed or incomplete score/possible pairs suppress estimates rather than being silently ignored. An empty or ungraded simple-points row is excluded, explicitly entered zero counts, and above-possible scores still support extra credit. Zero or negative points possible are rejected. The final-exam and target tabs suppress projections if their relevant inputs are invalid; weights remain between 0% and 100%. Displayed category weight totals are rounded to two decimal places, without rounding the calculation itself. Imported grades and their policies are unchanged.

Reproduce: `npm run test:unit -- tests/unit/grades/manual-input.test.ts` (23 tests) and `npx playwright test redesign.spec.ts -g "manual calculators reject invalid inputs"`. Local full unit suite 321/321, DB integration 64/64, build, typecheck, lint and 7/7 local HTTP smoke checks passed. 70 Playwright cases discovered; the new browser case and full suite need independent rerun because the executor lacks Chromium. No merge, deploy, or real-user pilot. The previous full audit's open mobile/accessibility findings and real-device/pilot gates remain.


## Practice-tool reliability follow-up (2027-01-01)

The user supplied Claude Code's review summary of `b1f0c1c`: 70/70 browser, 321/321 unit, 64/64 integration, build/typecheck/lint clean and 940 independently calculated cases. The reviewer found one 5px overflow, one minor axe issue across 200 captures, quiz answer IDs, exact-string grading of prose, demo instruction leakage, missing password change/reset, and offline failures. The full HTML report/screenshots have not been inspected.

| Synthetic case | Previous behavior | New behavior |
| --- | --- | --- |
| Multiple choice stored as B, text "Two" | Results display B | Results display Two; scoring still uses stored ID |
| Correct explanation in different words | Marked wrong | Self-review with reference and explanation; excluded from scored denominator |
| All written questions | Misleading numeric score | No objective score shown |
| Inferred topics | Instruction to label topics echoed | User-facing provenance; policy separate from data |
| Failed study-tool request | Unhandled rejection or optimistic false progress | Inline error; quiz draft retained and flashcards advance only on confirmed save |

No migration: new attempts store objective-only totals; historical attempt scores are unchanged. A network failure can have an uncertain server outcome; do not assume retry is exactly-once. Generation/deletion failures ask the user to reload before retrying. Browser interactions still need verification. Mock output remains a limited demo, not a live tutor.

Run `npm run test:unit -- tests/unit/quiz-grading.test.ts tests/unit/ai-core.test.ts`, `TEST_DATABASE_URL=... npm run test:integration`, `npm run typecheck`, `npm run lint`, `npm run build`, and `npx playwright test ai-assistant.spec.ts`. Local results: 327 unit (six added), 64 integration (existing grading case strengthened), build/typecheck/lint and 7 local HTTP smoke checks passed; 70 Playwright cases discovered but unusable local Chromium launcher (missing executable), so the amended browser case is unverified.

Remaining release gates: authenticated password change and secure recovery via approved verified email infrastructure; dependency audit, full mobile/accessibility and offline re-review, real-device validation, pilot approval, and consenting student feedback. Do not merge or deploy from this checkpoint. No real student data or LMS credentials were used.
