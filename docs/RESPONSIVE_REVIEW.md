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
