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

## Required UI development workflow

- Before any UI change, read the current section at the top of [docs/UI_DESIGN_SYSTEM.md](docs/UI_DESIGN_SYSTEM.md) and [docs/responsive-layout.md](docs/responsive-layout.md). Inspect the selected main-based branch's real JSX, component imports and CSS cascade; screenshots alone are not a specification of implementation.
- When a user gives a reference screen or asks to apply its design elsewhere, locate the actual component used there first. Reuse that component (and its existing tokens); extend its API only if needed. Do not copy similar JSX, recreate a search/date/menu control or merely imitate the appearance with feature-specific CSS.
- Use ManagementTabs, PageToolbar/ToolbarGroup, SearchField, ReaderPeriodNavigator/ReaderPeriodDialog/ReaderYearPicker, ReaderViewSegment and ReaderMoreMenu as appropriate. For body UI use SummaryMetrics, StatusText/SaveStatus, ListTable/ListTableSurface, WorkspaceSidebar/TeacherWorkspace, Field, Button, Modal, Confirm, Disclosure, Empty and ContentSkeleton where the existing semantics fit. Check their current implementations and import paths before editing.
- Shared geometry, typography, colors and spacing belong in design-tokens.css, design-system.css, design-components.css and the owning shared component styles. Do not add a per-feature override of a shared size, gap, color or interaction just to match a screenshot. Keep feature CSS for domain layout and explicitly documented exceptions. If a common change is needed, fix the shared owner and inspect its other consumers.
- Search, when supported, belongs in the first visible tool row after management steps (scope/period can precede it in the same row); do not introduce new search merely for consistency. Keep annual teaching-day metrics within the annual calendar toolbar, avoid duplicated year selection in event planning, and preserve the specialized editable grids, permissions, data entry, history, print, and dirty guards.
- Before completing a UI PR, record reference components and source paths, reuse/extension choices, removed duplicates, justified exceptions, affected consumers and test results. Test real component behavior as well as computed geometry at mobile and desktop widths; include dark theme, large text, keyboard and print as applicable. Never equate a build or a static mockup with visual acceptance. Use the PR checklist in the design-system document. Do not claim a pending CI result, or deploy without the existing approval/verification procedure.

## Renewal regression checks

- Reuse the lesson sheet in src/components/ui/dynamic-table.tsx and the matching data model in src/lib/dynamic-table.ts. Keep calculated values separate from editable inputs. Exercise paste, undo, keyboard selection, failed saves and touch layouts.
- Separate draft writes and publication. Validate membership and current grants at the server and database boundary. Test permission removal, multiple grant paths, stale versions and cross-school reads with isolated fixtures. Use the existing school identity and stable record IDs across year boundaries.
- Compare production builds with scripts/measure-workspace.mjs on the same machine and browser. Report compressed transfer, request count and interaction timings separately from static asset size. Preserve cache boundaries by account, school, role and applicable period. Never infer production percentiles from synthetic samples.
- Check existing components and dependencies before adding a library. Verify production, rehearsal, build and test references before removing a file. Record migration constraints and remaining checks in docs/RENEWAL.md and SECURITY.md.
