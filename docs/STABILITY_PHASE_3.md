# Stability phase 3 — academic calendar (2026-12-01)

## Scope
Synthetic 2027 middle school, grades 1–3, two classes per grade. Monday 7, Friday 5, other weekdays 6 periods. Only sample term dates and closures are present; 238 baseline days are a test fixture, not a compliant school calendar.

## Direct calculation verification
Executed the extracted production academic calculation functions with TypeScript annotations removed, injected deterministic date helpers and synthetic fixture. Independent expected deltas passed:
- Monday 2027-10-11 uses Friday schedule: 7 -> 5 periods, school-day count unchanged.
- Tuesday 2027-10-12 discretionary closure: 6 -> 0 periods, one fewer school day.
- Grade 2 event on 2027-10-15 periods 1–3: grade 2 career 3, subject 2; grades 1 and 3 subject 5.
- Move to Monday 2027-10-18: original Friday subject 5 restored; Monday career 3, subject 4.
- Cancel event: grade and six class totals equal the pre-event state exactly.

## Product defect and fix
The date editor previously changed event metadata only; slots are keyed by date, so changing the start date of a single-day event could remove existing period allocations on save. moveSingleDayEvent moves both boundaries and the grade/class slots together. Date edits reset old selections and period-edit undo history. Multi-day boundary edits retain their normal range-edit meaning and show a warning if assigned dates fall outside the new range. This is intentionally not automatic translation of every multi-day event.
The new helper was directly executed with a grade-wide assignment and class exception; move and reverse move passed. The previous behavior was identified from source inspection, not browser execution.
Regression assertions added to academic.test.ts and academic-calendar.test.ts. Full Vitest, browser, lint, typecheck and build not run in this session.

## Database tests
Updated calendar_items.sql for explicit calendar permission and extended it to verify atomic event movement and deletion including linked allocations, conflict rejection, history and immutable confirmations.
Final isolated acceptance run: 9/9 SQL files passed (school_levels, rls, planning_refinement, calendar_confirmation, shared_work, assessment_school_scenarios, school_lifecycle_a, curriculum_lifecycle_a, calendar_items). All fixtures rolled back. No production DB write or deployment requested or performed.

## Remaining
Verify actual browser date editor, published home/weekly/monthly/teaching-plan views, export and timetable resolver against the same event lifecycle. Validate real complete school calendar and student-path curriculum targets separately. Next scenario: timetable planning and operation, concurrent changes, special bell schedules, multi-lesson exchanges and semester transition.
