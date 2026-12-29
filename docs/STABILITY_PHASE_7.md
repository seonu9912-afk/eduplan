# Stability phase 7 — optional module adoption (2026-12-01)

## Actual acceptance database verification
New optional_modules_a_f.sql creates six distinct synthetic six-class schools and explicitly grants only selected planning domains. All data rolled back.
- A: all grants, real shared work, calendar change, curriculum draft, teaching course, staffing scenario storage and normalized timetable save; work survives the other writes. Minimal coexistence smoke, not full cross-feature linkage.
- B: calendar and shared work saved independently, calendar save preserves work; no curriculum or timetable records.
- C: manual course (unlinked subject and 68 manual hours), lesson and assessment draft saves without curriculum, calendar or timetable records.
- D: curriculum draft 396 marker hours and staffing scenario storage without calendar/timetable. Actual full staffing calculation not run in this phase.
- E: normalized basic timetable save and publication with real class/subject/staff references and bell times, without a curriculum plan or annual calendar. Shared subject registry setup needed a temporary curriculum grant; revoked before timetable write. Dated operational UI currently requires an official calendar; no unsafe fallback to guessed school days.
- F: shared work without any calendar/curriculum/timetable record or domain grants; existing shared-work test covers ordinary member permissions.
Privileged fixture inspection verifies actual absence of unused records, not RLS invisibility.
19 accumulated SQL suites passed in two batches. No production mutations.

## Code improvements
- weekly-plan-grid.tsx uses existing LessonEditor with manualOnly when no usable calendar weeks exist; works for empty and nonempty units. Existing weekly flow retained; no duplicate unattached editor in manual mode.
- lesson-editor.tsx manualOnly disables generated calendar drafts and explains direct entry; row count capped at 500 for add/clone.
- teaching-calendar-context.ts rejects work-only synthesized annual projections explicitly marked hasOfficialCalendar=false. Draft calendars (undefined flag) remain usable.
- Added regression assertions in teaching-calendar-grid.test.ts for independent entry and later matching of saved units to real calendar weeks.
- Directly executed extracted linkedTeachingCalendar source (annotations removed; date-grid and schema stubbed) before/after: work-only projection previously generated a row, fixed returns none, genuine calendar passes through. Actual browser editing not run.

## Remaining decisions/gates
Common subject registry currently requires curriculum permission. Consider independent narrow master-data setup without granting curriculum-plan editing. Standalone dated timetable operations need an explicitly maintained minimum operating calendar or another deliberate source of verified school days; basic timetable publication/read is independent already. Do not present guessed dates as confirmed. Full app, browser, TypeScript, Vitest, build, mobile performance, and real integrated calculations not run. Phase 4 database guard remains staged rather than migrated. No main merge/deployment. Next phase: final integration, build/browser and performance gates.
