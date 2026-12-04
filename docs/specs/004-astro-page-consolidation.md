# Spec 004 — Astro Page Consolidation

## 1. Goal and visible outcome

The five destinations in [frontend.md](../frontend.md) §2 exist as real Astro routes: `/`, `/history`, `/history/[id]`, `/analytics` and `/admin`, each a server-rendered page mounting one React island. The hash-routed SPA shell, the unmounted legacy composer tree and the broken navigation links are removed. No capability is lost: the composer still runs one-model benchmarks against the real API and the administration CRUD still uses `/api/admin`.

## 2. In scope / out of scope

In scope:

- Astro pages for `/`, `/history`, `/history/[id]`, `/analytics` and `/admin`, plus the real `404` page for unknown routes.
- One shared shell in `src/layouts/` that renders the v0 chrome: navigation header with real hrefs, dark/light theme handling and the `src/ui` design-system styles.
- Existing v0 screens mounted as per-page islands with their current data sources.
- `/admin` keeps the wired legacy sections (`ProvidersSection`, `ModelsSection`, `PricesSection`) and migrates their hand-rolled styles onto the design system.
- Removal of the hash router (`ArenaApp`, `route.ts`), the unmounted legacy benchmark tree (`src/components/benchmark`) and the mock v0 `AdminScreen`.
- Page-level e2e tests for every destination and updated assertions for the new markup.

Out of scope:

- History and analytics real-data wiring and live streaming; slices 005 and 006.
- Any backend, API or persistence change.
- Visual redesign of the v0 screens; the design system stays as-is.
- A separate design-system slice: the v0 tokens in `src/ui` already fill the role described in [frontend.md](../frontend.md) §10.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [frontend.md](../frontend.md) | §2 navigation and pages, §7 shared UI states, §8 accessibility and responsive behavior, §9 frontend boundaries, §10 design system intent and implementation status |
| [architecture.md](../architecture.md) | §4 process model, §5 module boundaries (`pages/`, `layouts/`, `components/`) |
| [testing.md](../testing.md) | §2 test layers, §7 API and UI tests |

## 4. Contract

Pages and islands:

| Route | Astro page | Island | Data source |
| --- | --- | --- | --- |
| `/` | `pages/index.astro` | `ComposerScreen` | `GET /api/catalog` and `POST /api/benchmarks` (unchanged one-model run) |
| `/history` | `pages/history.astro` | `HistoryScreen` | `src/ui/data` fixtures until slice 005 |
| `/history/[id]` | `pages/history/[id].astro` | history detail island extracted from `HistoryScreen` | `src/ui/data` fixtures; unknown ID renders the not-found state |
| `/analytics` | `pages/analytics.astro` | `AnalyticsScreen` | `src/ui/data` fixtures until slice 006 |
| `/admin` | `pages/admin.astro` | `ProvidersSection`, `ModelsSection`, `PricesSection` | `GET/POST/PATCH /api/admin/*` (real CRUD preserved) |
| unknown | `pages/404.astro` | `NotFoundState` | — |

- The shared shell replaces `Layout.astro`'s hand-rolled styles: it imports the v0 design-system stylesheet and renders `TopNav` with real hrefs and the active destination, plus `ThemeToggle` with the existing `llm-arena-theme` persistence.
- `TopNav` receives the active destination as a prop from each page instead of deriving it from the URL hash.
- The composer island preserves its exact current behavior: multi-select picker, submission gating, one-model run, polling display and error states. Slice 004 replaces polling with SSE.
- The history detail island reuses the existing detail rendering from `HistoryScreen`; an invalid or unknown ID renders the not-found state required by [frontend.md](../frontend.md) §2.
- The admin sections keep their API wiring; only their styles migrate onto the design system.
- Deleted: `src/ui/ArenaApp.tsx`, `src/ui/domain/route.ts`, the whole `src/components/benchmark` tree, the mock `src/ui/screens/admin/AdminScreen.tsx` and the unused simulation modules (`useLiveRun.ts`, `startBenchmark.ts`, `runSimulation.ts`, `runTarget.ts`).
- Kept: the `src/ui/data` fixtures consumed by the still-mocked screens, the `src/ui/domain` helpers and every shared component.
- Unit tests for deleted modules are removed; where the v0 equivalent lacks coverage (metric formatting, unknown-value display), the test migrates to the `src/ui` module that now owns the behavior.

## 5. Invariants

- Every destination in [frontend.md](../frontend.md) §2 is reachable by a real URL; no hash routes remain.
- No capability regresses: the composer still starts a real benchmark and the admin sections still perform real create/edit/deactivate.
- The design system in `src/ui/styles/arena.css` is the single styling truth; no new hand-rolled page styles are added ([frontend.md](../frontend.md) §10).
- The browser never receives provider API keys, provider base URLs or environment values ([frontend.md](../frontend.md) §9).
- Mocked screens (history, analytics) never present fixture data as live or persisted.
- The accessibility contract is unchanged: landmarks, keyboard operation, visible focus and text/icon statuses ([frontend.md](../frontend.md) §8).

## 6. Required test scenarios

E2E pages (`tests/http/*.e2e.test.ts`):

- `GET /` renders the composer shell and the shared navigation with hrefs to the five destinations.
- `GET /history`, `GET /analytics` and `GET /admin` render their pages.
- `GET /history/<unknown-id>` renders the not-found state.
- An unknown route renders the 404 page.
- `composerPage.e2e.test.ts` assertions are updated to the served markup.

UI logic (`.test.ts`):

- Composer validation and submission gating remain covered.
- Formatting helpers keep coverage after the legacy-module deletion; tests migrate to the `src/ui` equivalents.

Manual checks:

- The theme toggle persists across pages; navigation works in both directions; a one-model benchmark run works end to end from `/`.

## 7. Definition of done

- All five destinations work as real routes with a shared navigation header; no broken links.
- No imports of the deleted modules remain; the repository has one UI pattern.
- The composer still creates a benchmark and the admin sections still perform real CRUD.
- Typecheck and the full Vitest suite pass with reported output; no automated test calls a real provider.

## 8. Risks and open decisions

- `GET /api/benchmarks/:id` already exists, so `/history/[id]` could consume real data in this slice. Deferred to slice 005 to avoid wiring the detail view twice before its streaming contract exists. Confirm during research.
- Full page loads replace SPA transitions; the catalog refetch on each navigation is acceptable for a local, single-user tool. Confirm.
- Extracting the detail rendering out of `HistoryScreen` may be awkward; mounting `HistoryScreen` with a preselected ID on the detail page is an acceptable implementation alternative.
- Deleting the v0 `AdminScreen` mock assumes the wired legacy sections remain the administration UI; connecting the v0 screen instead would duplicate working CRUD. Confirm.
- The renumbering note in [specs/README.md](README.md) records that this slice runs first; slice 005's frontend contract lands on the pages this slice creates.
