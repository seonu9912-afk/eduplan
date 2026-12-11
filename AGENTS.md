<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## EduPlan development baseline

- Branch from `main`, the live production source. Historical recovery/develop branches and dated documents are not current specs.
- Always pass `ref: main` (or an explicitly selected main-based feature branch) when fetching files through GitHub integrations. Do not infer the live baseline from the repository default branch; verify the production deployment SHA and compare the proposed branch to `main` before editing.
- Recovery PR #30 is historical only. Do not merge or retarget it to `main`; port independently reviewed changes against current code. PR #31 is the separate main-based AirKorea improvement.
- Preserve the school-first planning model: canonical school/year, staff, subject, class, curriculum, calendar, timetable and published versions; never silently overwrite historical plans or actual lesson records.
- Before a change, read README.md, STATUS.md and DEPLOYMENT.md. Consult docs/DEVELOPMENT_BASELINE_20261211.md for the December restart inventory, not as a substitute for checking current refs. Non-main Git auto-deployment is disabled; do not assume a preview exists. Use a feature branch and run `npm run check` and `npm run build` before merging.
- Historical migration SQL is immutable; use `npm run check:migrations`. Follow docs/MIGRATION_HISTORY.md. Do not run db push, repair, reset or replay on production merely to resolve a version mismatch.
- Use isolated acceptance data for E2E; never copy actual school records or credentials into fixtures, commits, or logs. Do not delete legacy code until reference and regression checks confirm it is unused.
