# Canvas integration

**Status:** implemented and tested against a *fake* Canvas server (Canvas-shaped JSON, pagination, token refresh,
rate limits, hostile responses). It has **not** been run against a real Canvas instance because that requires a
developer key that only a Canvas administrator can create. Everything below is what is needed to turn it on.

## How it works

Official **OAuth2 authorization-code** flow ([Canvas OAuth docs](https://canvas.instructure.com/doc/api/file.oauth.html)):

1. The student enters their school's Canvas address (`myschool.instructure.com`). The server validates it
   (`normalizeCanvasHost`): https only, real DNS name, no IPs/ports/credentials, and it must match
   `CANVAS_ALLOWED_HOSTS` (or be under `instructure.com` when the list is empty). This is the SSRF/phishing gate.
2. The server generates a PKCE code verifier (`src/lib/lms/canvas/pkce.ts`, RFC 7636), stores it server-side only
   (never sent to the browser) alongside a one-time `state` (hash only) bound to the signed-in user, and redirects to
   `https://<school>/login/oauth2/auth?client_id=…&response_type=code&redirect_uri=…&state=…&scope=…&code_challenge=…&code_challenge_method=S256`.
   PKCE is defence-in-depth on top of the client secret this app already sends — Canvas developer keys don't require
   it, but a Canvas instance that supports it will validate the `code_verifier` on exchange.
3. The student signs in **on Canvas** and approves read-only access. The app never sees their password.
4. Canvas redirects to `/api/connect/canvas/callback?code=…&state=…`. The server checks `state`, exchanges the code
   server-to-server (`POST /login/oauth2/token`, including the stored `code_verifier`), **encrypts** the access/refresh
   tokens (AES-256-GCM) and runs a first sync.
5. Refresh tokens are used automatically when an access token expires (`grant_type=refresh_token`).
6. Disconnect calls `DELETE /login/oauth2/token` (best effort), then deletes the stored credentials and all imported data.

## What you need (not fabricated, must be obtained)

1. **A Canvas Developer Key** (Canvas: *Admin → Developer Keys → + API Key*), created by the school's/district's Canvas
   administrator (or issued through an Instructure partnership for multi-school use).
   - **Redirect URI:** `<APP_URL>/api/connect/canvas/callback` (must match exactly, https in production).
   - Turn the key **On**. If you enable **Enforce Scopes**, allow the read-only scopes below.
2. Put the credentials in `.env`:
   ```
   APP_URL="https://your-app.example"
   CANVAS_CLIENT_ID="…"
   CANVAS_CLIENT_SECRET="…"
   CANVAS_ALLOWED_HOSTS="myschool.instructure.com"      # comma-separated; strongly recommended
   ```
3. A written agreement / approval from the school or district as required for accessing student records
   (see [PRIVACY_SECURITY.md](PRIVACY_SECURITY.md); this is a legal step, not a technical one).

> A developer key is scoped to the Canvas account that owns it. Supporting many schools with one client ID needs an
> Instructure-approved (inherited/global) key or one key per school. The MVP supports a single client ID/secret pair;
> per-host credentials are on the [roadmap](ROADMAP.md).

## Scopes requested (all read-only, `GET` only)

```
url:GET|/api/v1/users/:user_id/profile
url:GET|/api/v1/courses
url:GET|/api/v1/courses/:course_id/assignment_groups
url:GET|/api/v1/courses/:course_id/assignments
url:GET|/api/v1/courses/:course_id/students/submissions
url:GET|/api/v1/courses/:course_id/modules
```

Scope identifiers must be confirmed against the *Scopes* list on your Developer Key screen (Canvas changes them over time).
If a school does not enforce scopes the parameter is ignored. If it does and a needed scope is missing, the API
returns 401/403 and the app shows "please sign in again" or treats optional data (modules) as empty.

## Endpoints used

| Data | Endpoint |
| --- | --- |
| Courses + student's official grade + syllabus | `GET /api/v1/courses?enrollment_type=student&enrollment_state=active&include[]=total_scores&include[]=term&include[]=syllabus_body` |
| Assignment groups, weights, drop rules | `GET /api/v1/courses/:id/assignment_groups` |
| Assignments (+ rubric) | `GET /api/v1/courses/:id/assignments` |
| The student's **own** submissions (score, missing, excused, late) | `GET /api/v1/courses/:id/students/submissions?student_ids[]=self` |
| Modules (titles only) | `GET /api/v1/courses/:id/modules?include[]=items` |

Pagination follows `Link: rel=next` **only when it stays on the school's origin**. Redirects are never followed with the token attached.

## What is mapped, and how

- `apply_assignment_group_weights` → `weighted` vs `points`. Group weights only count when the course applies them.
- `rules.drop_lowest / drop_highest / never_drop` → the engine's drop rules.
- `hide_final_grades` or missing totals → no official grade shown (the UI says "Not shared by your school").
- Submission `missing` counts only when there is no score (a recorded score always wins). `excused` and
  `omit_from_final_grade` / `not_graded` assignments are excluded from calculations.
- Unpublished assignments are skipped. Links back to Canvas are kept only when they point at the school's own host.
- Quiz module items are linked to their assignment through `assignment.quiz_id`.

## Known differences from Canvas' own calculation

- Late/missing **policies** and hidden (muted) assignments are not visible to students through the API; estimates can differ. The UI compares the estimate with the official score and explains any gap over 0.5 points.
- "Drop highest" tie-breaking and per-assignment extra-credit flags are approximated.
- The school's own **grading scale** is not fetched yet (Canvas' default scale is used and labelled).

## Verifying against a real Canvas (checklist for the first live run)

1. Configure the env vars, restart, connect with a **test student** account.
2. Compare each course's official score with the app's estimate; investigate any warning about differences.
3. Confirm modules, syllabus, rubrics and assignment groups appear; check the server log for `[sync]` errors.
4. Revoke the app in Canvas (*Account → Settings → Approved Integrations*) and confirm the app shows "please sign in again".
