# Proposed opt-in student pilot (not launched)

## Scope and prerequisites
- Recruit 5–10 consenting **adult** college students after founder approval. Use Ace's sample-school workflow and fictional records only for this initial usability study. Do not connect real Canvas accounts, collect course grades, ask for school credentials, or use a live AI provider.
- First validate production build, account isolation, authentication, export/deletion and core browser flows. Resolve any security or reliability problems before inviting participants.
- Use a separately approved staging deployment with HTTPS, sample data, mock AI, LMS OAuth disabled, restricted enrollment (e.g. time-limited invitations), and an explicit deletion policy. Existing multi-account deployment does not currently guarantee invite-only signup; implement/verify enrollment restriction or use supervised local sessions instead. Do not launch until this is resolved.
- Explain this is a prototype, not official grade advice. Testers may withdraw and request deletion; collect no grades, screenshots of actual academic records, school passwords or unnecessary contact information. Review privacy requirements before expanding to real records.

## Test script (15 minutes)
1. Open sample-school dashboard; locate a fictional course.
2. Identify its current estimated grade and distinguish it from an official grade.
3. Change a hypothetical assignment score and calculate a target.
4. Find an upcoming assignment and its study checklist; try demo Ask Ace.
5. Reset the hypothetical scenario; locate account deletion and data export.

## Minimal feedback (anonymous if practical)
- Did you complete each task? yes / no / needed help.
- How easy was the experience (1–5)?
- Did you understand the estimate and its assumptions? yes / no / unsure.
- What confused you, broke, or felt useful? Describe without personal course information.
- Would you use a future real-school version? yes / no / maybe; why?
- Optional permission to contact for follow-up, recorded separately from responses.

## Evidence and iteration
Record actual consented participant count, completed tasks, recurring issues and severity. Do not fabricate usage. File reproducible anonymized issues, prioritize correctness/privacy blockers first, fix with regression tests, and retest. Compare task success and usability feedback in a second round; small-sample feedback is directional, not a claim of market fit.

**Current status:** proposed; zero recruitment or participant feedback has been obtained in this engineering run. Founder approval, staging or supervised sessions, and browser validation are pending.
