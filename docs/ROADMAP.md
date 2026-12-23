# Roadmap

## Safest next step
**Run the Canvas adapter against a real Canvas test instance** with a developer key and a *test student* account
(follow the checklist at the end of [CANVAS_INTEGRATION.md](CANVAS_INTEGRATION.md)), and start the **legal/privacy review**
in parallel. Everything else builds on those two things being real. Once real course data is flowing, verify the
AI homework assistant against it in demo mode first (no API key needed) before ever turning on a real AI provider
against real student records — see [AI_ASSISTANT.md](AI_ASSISTANT.md).

## 1. Harden before real users
- Replace the dev `sync:worker` script with a real job runner: durable queue/retry with backoff, multi-instance-safe locking, failure alerting (a basic scheduled-sync sweep and `SyncJob` history already exist — see ARCHITECTURE.md §6).
- Per-user time zone; shared rate-limit store (used by auth, sync, AND the AI chat/generation limits).
- Email verification + password reset; optional Google/Microsoft SSO (Auth.js can front the existing `Session` table).
- Audit log of connect/disconnect/export/delete; incident-response runbook; dependency and secrets scanning in CI.
- Fetch the school's grading standard and late/missing policies to shrink the estimate-vs-official gap.
- Formal accessibility audit (keyboard + screen reader) and fixes.
- Verify the real Anthropic AI provider against a live key (see AI_ASSISTANT.md), then decide the production default (demo mode is deliberately the default today).
- Stream AI chat replies token-by-token instead of waiting for the full response.

## 2. Infinite Campus
**Do not build against undocumented endpoints or ask for credentials.** Steps:
1. Contact Infinite Campus and a participating district to learn what officially supported, student-authorized access exists
   (district-registered API application, data-exchange agreement, or a partner program). Record the answer in this file.
2. Get written approval from the district; obtain the credentials/registration the district issues.
3. Implement `InfiniteCampusProvider` (the class already exists and rejects every call): map its grade, course and
   assignment data to the normalized models; add a descriptor status change from `coming-soon` to `available`;
   add the auth entry route. Districts often expose **weights and categories differently or not at all**, so expect
   `weightsKnown=false` cases; the engine already degrades to low-confidence warnings.
4. Add fixtures + adapter tests in the same style as `tests/unit/canvas.test.ts`.

## 3. Other providers (each is one adapter + descriptor + factory case)
| Provider | Likely official path | Notes |
| --- | --- | --- |
| Google Classroom | Google OAuth + Classroom API (read scopes) | Grades are limited; often points-only, few weights |
| Schoology | OAuth 1.0a / partner API | District enablement required |
| Blackboard | REST API (Learn) with app registration | Admin-registered application |
| PowerSchool | District-approved plugin/API access | Gradebook-centric; little course content |

## 4. Product
- Multi-variable "what to aim for" planner (distribute effort across assignments by impact).
- Study scheduling (calendar export, reminders), with notification consent for minors handled carefully.
- Curated resource library per course/textbook (still no republishing of copyrighted course material).
- Parent/guardian read-only view with consent workflow (needed for any under-13 support).
- Per-school Canvas credentials and an admin console for schools/districts.
