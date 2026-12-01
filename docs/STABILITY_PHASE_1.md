# School lifecycle stability — Phase 1 (2026-12-01)

## Source and environment
- Baseline: deployed main commit `6ae8def7c99034d4c0bfc2c1fbaa5155db0a2c8a`, production deployment `dpl_4LATwgMiFRXtr8JwnhtmrzVFFHE6`.
- The GitHub repository default branch is the older recovery branch. Always explicitly select the deployed source SHA or reviewed integration branch; do not silently use the default branch.
- Run synthetic SQL only against the isolated eduplan-acceptance project; every scenario starts a transaction and rolls it back. Production is read-only for this audit.
- Production and acceptance migration ledger IDs differ. A read-only comparison of pg_get_functiondef hashes matched 26/26 functions (public/private overloads) for create_school, handle_new_user, save_academic_year, ensure_school_year, save_planning_permission, can_plan, manage_member, guard_planning_domain, save_semesters, save_annual_plan, confirm_academic_calendar, guard_shared_work_source, write_shared_work, shared_work_year, publish_school_plan, planning_access. This does not establish full schema/data/trigger parity. Do not replay migrations to reconcile timestamps.

## Actual final SQL run (acceptance)
| File | Result |
| --- | --- |
| school_levels.sql | PASS |
| rls.sql | PASS |
| planning_refinement.sql | PASS |
| calendar_confirmation.sql | PASS |
| shared_work.sql | PASS |
| assessment_school_scenarios.sql | PASS |
| school_lifecycle_a.sql | PASS |

The first four initially failed due to obsolete assumptions. Tests now reflect school-only signup, independent planning-domain grants, hidden unpublished drafts, and canonical shared-work writes. Invalid legacy annual work writes are rejected and tested for atomicity. The lifecycle scenario covers 15 users, 6 classes, event date change, authority boundaries, 7 classes in the next year, and ownership handoff.

## Product change
Domain-specific denied-edit guidance now names the missing permission and directs the user to the school administrator. Authorization is unchanged; no broader database permissions were granted. A Vitest case covers all six domain labels. Typecheck, build, Vitest and browser execution remain unverified in this connector session and must run before merging or deployment.

## Next gate
Use the same reviewed branch, run `npm run check` and `npm run build`, then Playwright against a separate app configured for the acceptance DB. Do not use the production URL for write scenarios. Compare other schema objects as the next modules require. Do not deploy from this test branch before review. Next scenario: multi-cohort curriculum, free semester, school autonomy and electives; independently calculate expected hours.
