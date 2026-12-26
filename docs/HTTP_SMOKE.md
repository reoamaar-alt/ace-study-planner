# Local production-server smoke check

The full Playwright browser suite remains the preferred UI check. This script is an additional, browser-independent smoke test: it submits the rendered Server Action forms over HTTP, using their hidden fields, and follows the same signed-in server routes. It does **not** execute browser JavaScript, check visuals or interactions, or simulate real student feedback.

## Reproduce

Use a **disposable local database**, never a deployed or real student database. Install locked dependencies (`npm ci`) and start local PostgreSQL (`npm run db:dev`, separate terminal). With the test database created:

```sh
export DATABASE_URL=postgresql://gradepath:gradepath@127.0.0.1:54329/gradepath_test
export APP_URL=http://127.0.0.1:3100
export TOKEN_ENCRYPTION_KEY="$(node -e 'console.log(require("crypto").randomBytes(32).toString("base64"))')"
export AI_PROVIDER=mock ANTHROPIC_API_KEY='' CANVAS_CLIENT_ID='' CANVAS_CLIENT_SECRET=''
export SINGLE_ACCOUNT_MODE=false
npm run db:deploy
npm run build
npm run start -- --hostname 127.0.0.1 --port 3100
```

The database URL above uses only the default fictional local development database account. Never reuse a real deployment's environment file or encryption key. Use the locally configured test database account if it differs. Keep the server bound to loopback. In another terminal:

```sh
ACE_SMOKE_CONFIRMED_TEST_SERVER=1 node tests/http/student-smoke.mjs
```

The script only accepts a loopback IPv4 HTTP origin (default port 3100). It generates two unique fictional accounts in memory, connects sample data, and attempts to delete both accounts on completion/failure; reset the disposable database if needed. Do not run it against a tunnel or proxy to a real service.

## Verified December 25, 2026

Node 24.24.0, Next 16.4.6 production build, local PostgreSQL 18.4, sample-school provider, mock AI. All seven checkpoints passed:

1. Anonymous export denied; draft privacy notice rendered.
2. Two fictional registrations and HTTP-only SameSite=Lax session cookies.
3. Sample-school import, dashboard, JSON export without credential fields and with no-store caching.
4. Authenticated course estimate, planner, upcoming pages render.
5. Second account cannot export/view first account's course.
6. Account deletion revokes its old session.
7. Second synthetic account deleted.

Limitations: no browser executable was available in the executor and the previous Playwright download was blocked. Neither hydration, client-side scenario interactions, responsive layout, accessibility, HTTPS cookie flags, real Canvas nor real student usage is proven here. Before recruitment, run the Playwright suite on a browser-capable machine and perform the supervised [pilot checklist](STUDENT_PILOT.md). No production deployment or recruiting has occurred.
