# Stability phase 6 — academic year rollover (2026-12-01)

## Scenario and database results
New year_rollover_a.sql extends the phase-5 synthetic teaching fixture. It uses a single school with 2027 (six classes) and 2028 (seven classes), no old class IDs reused. New year does not automatically duplicate staff. A continuing teacher retains the school-level identity but receives a different annual appointment; old homeroom IDs are rejected, duplicate identity is rejected even without an account, old appointment remains unchanged, a departing teacher is not copied. The fixture uses direct initial staff setup followed by actual save_staff_appointment RPC. New-year calendar save leaves the old calendar document/version unchanged. Four cohorts carry distinct marker hours; 2027 and 2028 totals 186 and 216 respectively. Admin handover, explicit permissions, departing member access and permission removal, and preservation of authored teaching/assessment plan all pass.

All 18 accumulated SQL suites rerun in two batches on isolated acceptance DB and passed; every fixture rolled back. Phase 4 staged linked swap patch is separate, not an active migration.

## Application improvements
- staffing.ts: alreadyAppointed recognizes stable teacher_id as well as user_id (previous UI only checked accounts). nextYearStaffDraft preserves identity and qualifications, makes a new appointment draft, resets homeroom, department-head flag, duties and reduced hours. Retains department as suggestion; active status changes to planned while non-active statuses stay unchanged. Only current member account remains linked. Does not mutate source.
- staffing.tsx: previous-year roster UI uses both helpers and labels already registered entries.
- staffing.test.ts: regression case added.
- Extracted and directly executed both helpers with annotations removed; ten assertions passed. Also executed year-transfer helper bodies using actual monthRange and operationNames and a pass-through annualSchema stub: leap-day conversion, department merge, excluding travel/duty and participant/resource metadata, no duplicates on repeat, preserving existing target periods and filling missing rows passed. This is not a full schema or browser test.

## Limits
No production DB changes, merge or deployment. No full TypeScript/Vitest/build/browser run. Full year-to-year timetable/teaching publication, explicit import via UI, concurrency and real school data remain to verify. Earlier timetable version tests cover date-effective versions, not all cross-year integration. Next phase: independent optional module adoption.
