# Education requirements and operation storage — acceptance verification

- Target: separate `eduplan-acceptance` database, not production.
- Applied review SQL in `docs/sql-review/school-education-requirements.sql` and `docs/sql-review/school-education-operation.sql` via Supabase acceptance migration `20261203112634_school_education_requirements_and_operation_acceptance`.
- Both private version tables installed. RLS enabled, authenticated direct insert denied, anon save RPC execution denied.
- Transaction test with existing acceptance-only school/year/admin context and temporary synthetic requirement/assignment: initial criteria save, identical save, operation save and readback, identical operation save, stale operation revision rejection, unknown subject/class rejection, newer criteria version preserving old pinned version, stale criteria write rejection, outsider read/save denial. No errors; transaction rolled back. Both tables confirmed zero rows afterward.
- Authentication checks in the test simulated the JWT subject; direct grants checked separately. Not a browser or full end-user role matrix test.
- No production migration applied. Review SQL is outside the repository migration directory. Generate and review a proper deployment migration (CLI unavailable in the current session), reconcile acceptance migration history, test full permissions/validation equivalence and browser flows before production deployment.
- Remaining: grade-scope parity for all school configurations, strict DB/client validation parity, operation plan rebase preserving assignments after a new criteria version, actual per-week reference and accounting, integrated rollout. No automatic legal compliance determination.
