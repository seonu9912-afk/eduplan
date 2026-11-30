# Curriculum lifecycle stability — Phase 2 (2026-12-01)

Baseline: Phase 1 stability branch, production source 6ae8def7. No production deployment or database mutation.

## Synthetic scenario
Use the isolated eduplan-acceptance project. The partial curriculum is a calculation fixture, not a complete or legally approved school curriculum. Three different entrance cohorts (2025–2027) have 17-week first terms and 16-week second terms. Korean has a 16-hour free-semester transfer; creative activities, school autonomy and elective courses have fixed semester hours. Two equal 32-hour electives form a choose-one set.
- Raw 3-year offerings: 667, 664, 661 hours (2025, 2026, 2027 respectively).
- 2027 operating-year raw total: 664 hours, using the grade corresponding to each entering cohort.
- All three DB documents and stored hours match the independently specified fixture. Duplicate choices are rejected without data loss. Confirmation snapshots and read-only teacher protection pass.
- SQL file: supabase/tests/curriculum_lifecycle_a.sql. Transaction rolled back.

## Defects reproduced and corrected
- Unassigned concurrent electives were counted as student-path hours: two 32-hour courses showed 64. The cohort review now returns null until the ambiguity is resolved; valid choose-one returns 32.
- Overlapping choice sets could subtract the same hours twice (64 raw -> 0). The operating total now rejects overlaps, duplicate choice IDs and invalid/fractional required counts; a valid choose-one is 32.
- Detailed curriculum review and summary use the same cohort-review calculation; ambiguous cases display a review-required status rather than a misleading normal-range judgment.

The affected pure calculation functions were extracted from the before/after source with TypeScript annotations removed and directly executed in JavaScript using a synthetic two-course context; reproduced before and verified after. This is targeted logic execution, not the full Vitest suite or a browser/TypeScript/build test. Corresponding Vitest assertions were added to the repository and must run before release.

## Final database regression
PASS: school_levels, rls, planning_refinement, calendar_confirmation, shared_work, assessment_school_scenarios, school_lifecycle_a, curriculum_lifecycle_a (8/8, acceptance, rollback).

## Remaining gates
Full curriculum covering all required subjects and school-specific regulations; operational application of fixed activity hours when weeks change; real browser enrollment/confirmation workflow; export consistency; full typecheck, lint, Vitest, production build and Playwright. Next stage: calendar and cascading schedule changes. Do not merge or deploy until release gates are satisfied.
