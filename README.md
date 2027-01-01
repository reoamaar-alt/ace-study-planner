# Ace

A study-planning and grade-estimation web app for high-school and college students. It organizes courses and
assignments, estimates grades, works out the score needed to reach a target, and turns assignments into review
checklists. It also has a study assistant, "Ask Ace", that is designed to guide rather than give answers.

**Status: prototype running on fictional sample data.** Canvas LMS integration is written and tested against a fake
Canvas server, but has not been connected to a real school.

![Dashboard with fictional sample courses](docs/screenshots/01-dashboard.png)

## Features

| Area | Status |
| --- | --- |
| Grade engine: points and weighted grading, dropped scores, extra credit, final exams, target scores | Working |
| Dashboard, course pages, grade planner, trend chart, upcoming work | Working with sample data |
| Assignment review checklists with links to free learning resources | Working, rule-based |
| Accounts, sessions, data export, and account deletion | Working |
| Ask Ace chat, practice quizzes, and flashcards | Working in demo mode, which uses canned logic rather than a real AI model |
| Real AI replies through the Anthropic API | Written, not tested with a live key |
| Canvas sync (read-only OAuth) | Written, tested only against a fake server |
| Infinite Campus | Not implemented; shown as "Coming soon" |

Estimated grades are always labelled as estimates and kept separate from official grades.

| Grade planner | Ask Ace |
| --- | --- |
| ![Working out the score needed for a target grade](docs/screenshots/02-grade-planner.png) | ![Ask Ace declining to give a direct answer](docs/screenshots/03-ask-ace.png) |

## Tech

Next.js 16, React 19, TypeScript, PostgreSQL with Prisma 7, Tailwind CSS 4, Vitest, and Playwright.

- [`src/lib/grades`](src/lib/grades): grade calculations as pure functions
- [`src/lib/lms`](src/lib/lms): school-system adapters (sample data, Canvas)
- [`src/lib/ai`](src/lib/ai): AI providers, prompts, and academic-integrity checks
- [`src/server`](src/server): database access, authentication, sync, and encryption
- [`docs`](docs): [architecture](docs/ARCHITECTURE.md), [Canvas setup](docs/CANVAS_INTEGRATION.md), [AI assistant](docs/AI_ASSISTANT.md), [privacy and security](docs/PRIVACY_SECURITY.md), [limitations](docs/LIMITATIONS.md), [roadmap](docs/ROADMAP.md)

## Setup

Requires Node.js 20.19 or later. Docker is optional.

```bash
npm ci
cp .env.example .env     # then set TOKEN_ENCRYPTION_KEY; the command is in the file
npm run db:dev           # terminal 1: local PostgreSQL on port 54329
npm run db:deploy        # terminal 2: create the tables
npm run dev              # http://localhost:3000
```

Create an account, then choose **High-school student** or **College student** under *Sample school*. No Canvas or AI
credentials are needed.

- **Docker instead of `db:dev`:** `docker compose up -d db`.
- **Windows on ARM:** first run `npm i --no-save --force @embedded-postgres/windows-x64@18.4.0-beta.17`. Repeat it after any other `npm install`. The explicit version matches the lockfile.
- **Existing PostgreSQL cluster:** UTF-8 is now explicit for newly initialized development clusters. Existing databases retain their original encoding; back up and migrate to a new UTF-8 cluster if necessary. Do not delete existing data.
- **Cloud-synced folders:** set `PGDATA_DIR` to a folder that is not synced before running `db:dev`.

## Verified results

Latest local validation on 2027-01-01 (Linux, Node 24.24.0, locked dependencies):

| Check | Result |
| --- | --- |
| `npm run test:unit` | 327 of 327 passed (16 files) |
| `npm run test:integration` (isolated PostgreSQL 18.4) | 64 of 64 passed (8 files) |
| `npm run lint` and `npm run typecheck` | No errors |
| `npm run build` | Succeeded |
| `node tests/http/student-smoke.mjs` (isolated loopback server) | 7 workflow checks passed; not a browser test |
| `npm run test:e2e` | 70 discovered; amended quiz failure-recovery case pending browser rerun. Independent review of `b1f0c1c`: 70/70 passed, 940 independently computed calculator checks (user-supplied summary). |

See [responsive polish checkpoint](docs/RESPONSIVE_REVIEW.md) for contrast measurements, device test cases and outstanding browser checks. See [grade-engine reliability experiments](docs/GRADE_RELIABILITY.md) for exact before/after measures and test methodology; [code walkthrough](docs/LEARN_THE_CODE.md) for learning exercises and [proposed student pilot](docs/STUDENT_PILOT.md) for the opt-in validation plan.

See [local production HTTP smoke test](docs/HTTP_SMOKE.md) for a reproducible browser-independent check of the fictional account workflow. For the end-to-end tests, run `npx playwright install chromium` and `npm run build` first.

## Security and privacy

Canvas tokens are encrypted at rest, database queries are scoped to the signed-in user, and school-provided HTML is
sanitized. These controls have automated tests, but there has been **no independent security audit or legal review**.
Ace makes no FERPA or COPPA compliance claim and should not be used with real student records as it stands.

## Limitations

- Grade estimates can differ from official grades, because schools apply rules the app cannot see. The target solver and guaranteed range are intentionally unavailable for certain unequal-point drop rules; explicit what-if scenarios still work.
- There is no password reset, email verification, or multi-factor sign-in.
- Rate limits are kept in memory, so they only work with a single server.
- The academic-integrity check uses pattern matching and can be bypassed.
- `npm audit` reports 4 high-severity advisories in the Prisma command-line tool's dependencies.

See [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for the full list.

## How this was built

This project was built with Claude, an AI coding assistant, which wrote most of the code, tests, and documentation. I
set the goals, requested features, and directed the work. It should not be read as a sample of code I wrote by hand.

Ace is not affiliated with Instructure, Canvas, or any school. All names, courses, and grades shown are fictional.

## License

[MIT](LICENSE)
