# Stability round 2 — adverse scenarios, batch 1 (2026-12-01)

## Executed acceptance scenarios
All synthetic records rolled back in isolated eduplan-acceptance. Four new SQL suites passed:
- adverse_shared_work.sql: retries with same actor/key/payload keep exactly one entry, version and history; changed payload or another actor reusing same key rejected; removed member denied read/write. Existing pause/atomic batch/stale edit coverage retained.
- adverse_teaching.sql: first client saves version 4 -> 5; second stale payload rejected; document and version remain intact; unrelated teacher and departed owner writes denied.
- adverse_calendar.sql: two authorized actors edit different dates successfully; stale same-date edit rejected; revoked calendar grant blocks later save while prior writes remain.
- adverse_timetable_calendar.sql: calendar update invalidates prior planning source stamp; old timetable operation rejected without writing operation rows. Uses synthetic publication fixtures, not complete browser operation.

These model interleaving with sequential stale requests, not simultaneous independent transactions or a real network interruption.

## App fix and test
Source inspection found shared-work form fields editable while mutation was pending; success closes dialog, risking loss of edits made during the request. Also rejected close while pending could clear Modal's internal dirty flag before caller refused closure. Added optional closeBlocked to Modal, checked before reset/confirmation, disabled close button. SharedWorkDialog uses pending to disable fields, version changes and closure; early in-flight guard prevents replacing request state on duplicate submit. Added Playwright test to shared-work.spec.ts that intercepts and aborts the action after checking disabled inputs; expects preserved input and discard confirmation after failure. Not run: browser and full new build not verified in this batch. No production changes. Prior staged DB patch candidates remain pending.
