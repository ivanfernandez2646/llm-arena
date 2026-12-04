---
name: "astro_page_consolidation"
description: "Migrate the v0 hash-routed SPA to the real Astro routes of frontend.md section 2, with one shared shell, per-page React islands and dead frontend code removed"
created_at: "2026-12-04T09:16:10Z"

created_by:
  tool: "Claude Code"
  model:
    name: "GLM"
    version: "5.3"
    reasoning_effort: "high"

implemented_by:
  tool: "Claude Code"
  model:
    name: "GLM"
    version: "5.3"
    reasoning_effort: "high"

last_implementation_at: "2026-12-04T09:32:18Z"
has_completed_all_phases: "true"
---

# Astro Page Consolidation

## Goal

Implement [spec 004](../../../docs/specs/004-astro-page-consolidation.md): the five destinations of [frontend.md](../../../docs/frontend.md) section 2 exist as real Astro routes (`/`, `/history`, `/history/[id]`, `/analytics`, `/admin`) sharing one shell, the hash-routed SPA and the unmounted legacy trees are deleted, and no capability regresses: the composer still runs one-model benchmarks against the real API and the administration CRUD keeps its `/api/admin` wiring.

## Context

- Spec and criteria:
  - [Spec 004 — Astro Page Consolidation](../../../docs/specs/004-astro-page-consolidation.md): the slice being planned.
  - [frontend.md](../../../docs/frontend.md) sections 2 (routes), 7 (shared UI states), 8 (accessibility), 9 (boundaries) and 10 (design system intent and implementation status, updated by this slice's decision).
  - [architecture.md](../../../docs/architecture.md) section 5 for `pages/`, `layouts/` and `components/` placement.
  - [testing.md](../../../docs/testing.md) sections 2 and 7 for the test layers used here.
- Current frontend reality:
  - The live UI is the hash-routed SPA: [index.astro](../../../src/pages/index.astro) mounts `ArenaApp.tsx` (`src/ui/ArenaApp.tsx`), which switches screens from `src/ui/domain/route.ts` (`#/history`, `#/history/<id>`, `#/analytics`, `#/admin`).
  - The v0 screens and design system live under `src/ui/` (`src/ui/screens/composer/ComposerScreen.tsx`, `src/ui/screens/history/HistoryScreen.tsx`, `src/ui/screens/analytics/AnalyticsScreen.tsx`, `src/ui/components/`, `src/ui/styles/arena.css`). The composer island already calls `GET /api/catalog` and `POST /api/benchmarks`; history and analytics render `src/ui/data` fixtures.
  - The administration UI is the wired legacy tree `src/components/admin/` (`ProvidersSection.tsx`, `ModelsSection.tsx`, `PricesSection.tsx`), mounted by `src/pages/admin.astro` with `src/layouts/Layout.astro` and hand-rolled styles. These sections call the real `/api/admin` endpoints and must survive.
  - The unmounted legacy composer tree `src/components/benchmark/` and the unused v0 simulation modules (`src/ui/hooks/useLiveRun.ts`, `src/ui/domain/startBenchmark.ts`, `src/ui/domain/runSimulation.ts`, `src/ui/domain/runTarget.ts`) are dead code slated for deletion.
  - [composerPage.e2e.test.ts](../../../tests/http/composerPage.e2e.test.ts) still asserts the markup of the superseded legacy composer and needs its assertions updated to the served SPA markup.
- Conventions: AGENTS.md naming (Astro pages `kebab-case` mirroring URLs, React islands `PascalCase.tsx`), no comments in `src/**` TypeScript, typecheck via `npm run typecheck` and tests via `npm test`.

## Phases

### Phase 1: Shared shell and real routes for composer, history and analytics

Description: create the shared page shell consuming the v0 design system, mount the composer, history, history-detail and analytics screens as per-page islands on real routes, replace the 404 page and delete the hash-router shell. After this phase every destination except `/admin` is a real page; `/admin` keeps working unchanged with its current styling.

To-do actions:

- [x] Rewrite `src/layouts/Layout.astro` as the shared shell: import `src/ui/styles/arena.css`, render `TopNav` with real hrefs for the five destinations and the active destination passed as a prop, render `ThemeToggle`, keep the dark-by-default class and the inline `llm-arena-theme` script.
- [x] Update `src/ui/components/TopNav.tsx` to take the active destination as a prop instead of deriving it from the URL hash, and point its items at the real URLs.
- [x] Change `src/pages/index.astro` to mount `ComposerScreen` directly with `client:load`, removing the `ArenaApp` mount; keep the current composer behavior untouched (multi-select picker, submission gating, one-model run, polling display, error states). Implemented as a `ComposerApp` island that owns the run state `ArenaApp` used to hold.
- [x] Create `src/pages/history.astro` mounting `HistoryScreen` with `src/ui/data` fixtures, and `src/pages/analytics.astro` mounting `AnalyticsScreen` with the same fixtures. Implemented as `HistoryApp` and `AnalyticsApp` islands.
- [x] Create `src/pages/history/[id].astro` mounting a history detail island that reuses the detail rendering from `HistoryScreen` (extract an island or mount `HistoryScreen` with a preselected ID); an unknown or invalid ID renders the not-found state. Implemented by passing the route ID to `HistoryApp` as `benchmarkId`.
- [x] Update `src/pages/404.astro` to use the shared shell and `NotFoundState`.
- [x] Delete `src/ui/ArenaApp.tsx`, `src/ui/domain/route.ts` and the hash-routing glue that only they consume. Also deleted `src/ui/hooks/useHashRoute.ts`.
- [x] Update `tests/http/composerPage.e2e.test.ts` to assert the served markup of the new `/` page and the shared navigation hrefs.
- [x] Add page e2e coverage: `GET /history`, `GET /analytics`, `GET /history/<unknown-id>` renders the not-found state, and an unknown route renders the 404 page, following the existing standalone-server e2e pattern. Added `tests/http/historyPage.e2e.test.ts` and `tests/http/analyticsPage.e2e.test.ts`; updated `tests/http/notFound.e2e.test.ts`.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (`npm run typecheck` and `npm test`). Fix issues if any. `astro check` passed; plain `tsc --noEmit` failed on a pre-existing main-branch error (`import.meta.env` untyped without `astro/client`), fixed by adding `"astro/client"` to the tsconfig `types`. Full suite: 67 files, 430 tests passed. Also passed `activeScreen="admin"` to the shell on `src/pages/admin.astro` so the new navigation highlights the admin destination.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2: Admin onto the design system and dead frontend code removal

Description: fold `/admin` into the shared shell while keeping its real `/api/admin` wiring, then delete the unmounted legacy composer tree, the mock v0 administration screen and the unused simulation modules, migrating their test coverage to the `src/ui` equivalents.

To-do actions:

- [x] Update `src/pages/admin.astro` to use the shared shell; keep mounting `ProvidersSection`, `ModelsSection` and `PricesSection` with their API wiring unchanged. The page header uses the design-system classes and the hand-rolled `<style is:global>` block is gone.
- [x] Migrate the hand-rolled styles of the three admin sections onto the `src/ui` design system (arena.css tokens and shared components); no functional or request change. The sections now use `Button`, `inputClassName` and `Panel`; all fetches, payloads, confirm messages and the `arena:select-price-model` event are unchanged.
- [x] Delete the whole `src/components/benchmark/` tree (BenchmarkComposer, BenchmarkResultsPanel, the legacy ModelPicker and their helper modules).
- [x] Delete the mock v0 administration screen `src/ui/screens/admin/AdminScreen.tsx` and the unused simulation modules `src/ui/hooks/useLiveRun.ts`, `src/ui/domain/startBenchmark.ts`, `src/ui/domain/runSimulation.ts` and `src/ui/domain/runTarget.ts`. Operator caveat applied: `runSimulation.ts` and `runTarget.ts` are NOT deleted because `mockHistory.ts` uses them to build the fixtures of the mocked history and analytics screens; they are removed with the fixtures in slices 005 and 006. Also deleted `src/ui/screens/admin/priceVersionValidation.ts`, whose only consumer was the mock `AdminScreen`.
- [x] Remove the tests of the deleted modules under `tests/components/benchmark/`; migrate the coverage that still applies (metric and unknown-value formatting, error display) to tests over the `src/ui` modules that now own the behavior, matching the existing extracted-logic test conventions. Added `tests/ui/domain/formatMetric.test.ts`, `tests/ui/screens/composer/composerValidation.test.ts` and `tests/ui/components/statusVisuals.test.ts`.
- [x] Add a page e2e test for `GET /admin` asserting the served markup of the three sections within the shared shell. Added `tests/http/adminPage.e2e.test.ts`.
- [x] Verify no imports of the deleted modules remain anywhere in `src/` or `tests/` (grep), so the repository keeps exactly one UI pattern. Grep over `components/benchmark`, `AdminScreen`, `useLiveRun`, `startBenchmark` and `priceVersionValidation` returns no matches.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (`npm run typecheck` and `npm test`). Fix issues if any. Typecheck: 0 errors. Full suite: 66 files, 413 tests passed.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

## Next step

The plan is complete: all five destinations run on real routes with one shared shell and one UI pattern. The next step is generating the RPI plan for spec 005 (concurrent comparison, SSE and history), whose frontend now lands directly on the consolidated pages.

Legacy garage swept clean, one chassis left shining by 🧹 🛣️ 🐢 💨 (Turbotuga™, [Codely](https://codely.com)'s mascot)
