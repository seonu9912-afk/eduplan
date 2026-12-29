# Stability phase 5 — teaching and assessment (2026-12-01)

## Acceptance SQL
All isolated SQL tests rolled back. Prior ten suites rerun and passed; seven teaching-related suites passed individually in this phase: teaching, assessment_score_policy, assessment_submission_rules, school_assessment_policy, school_assessment_rules, school_teaching_format, teaching_lifecycle_a. Total 17 distinct SQL suites; not a single full CI run.
New teaching_lifecycle_a.sql fixture: six-class school, two ordinary members linked to staff appointments without assessment manager permission. Teacher creates own grade-common Korean plan with all two grade-2 classes; impersonation rejected; duplicate same-semester and overlapping annual common plans rejected, distinct semester allowed. Assessment-first draft persisted before lessons; unit and standard linked; calendar changed; explicit reference refresh preserved authored units and evaluations.
Existing teaching suite verifies version history, confirmed edits resetting draft, restored connections, private/cross-school access and curriculum reference retention. Assessment suites verify school-configured rules, score policies and submission checks.

## Changes
- teaching.ts: reviewTeaching now includes assessmentTermWarnings. Dated units with links outside the assessment's semester (including ambiguous term coverage) receive a review warning; no automatic content or link deletion. Undated units retain existing behavior. Duplicate links to same assessment produce one warning per unit.
- weekly-assessment-reference.ts: require an actual matching unit, not merely absence of conflict/changed flags. A wrong-week reference patch could previously return content, method and standards; fixed helper rejects it. Existing nonempty fields remain untouched.
- Added Vitest regression cases to teaching.test.ts and weekly-assessment-reference.test.ts.
- Direct execution of extracted source function bodies with TypeScript annotations removed verified warning vs aligned term, original content unchanged, wrong-week patch before/after, correct import and existing-field preservation. This is targeted logic verification, not complete app execution.

## Remaining gates
Full TypeScript/lint/Vitest/build/browser, actual rendered/exported submission reports, end-to-end publication and school-specific rules, concurrent teacher editing. No production DB mutation or deployment. Phase 4 DB guard remains a staged patch requiring migration review. Next: semester/year transition and optional-module operation.
