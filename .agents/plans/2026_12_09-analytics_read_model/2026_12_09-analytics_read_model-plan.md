---
name: "analytics_read_model"
description: "Implement the spec 006 analytics event-driven read model: terminal-result projection, startup reconciliation, GET /api/analytics/models and the real /analytics UI"
created_at: "2026-12-09T08:35:16Z"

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

last_implementation_at: "2026-12-09T10:46:19Z"
has_completed_all_phases: "true"
---

# Analytics read model plan (spec 006)

## Goal

Project terminal benchmark results into an `analytics_samples` read model driven by `BenchmarkResultCompletedDomainEvent` plus startup reconciliation, and expose per-model reliability, performance, usage and estimated-cost aggregates through `GET /api/analytics/models` and a real `/analytics` UI with date-range, provider and model filters. Unknown values are never coerced to zero, and provider-reported cost never enters an aggregate.

## Context

Important documentation (criteria are the source of truth):

- [docs/specs/006-analytics.md](../../../docs/specs/006-analytics.md): the slice spec being implemented.
- [docs/analytics.md](../../../docs/analytics.md): populations, exact percentile algorithm, aggregation rules, result contract.
- [docs/persistence.md](../../../docs/persistence.md) §3.6 (`analytics_samples`), §4 (integrity), §9 (analytics access).
- [docs/api.md](../../../docs/api.md) §1 (conventions), §2 (error envelope), §6 (analytics endpoint).
- [docs/frontend.md](../../../docs/frontend.md) §5 (analytics), §7 (shared states), §8 (accessibility).
- [docs/architecture.md](../../../docs/architecture.md) §4 (process model), §5 (module boundaries).
- [docs/testing.md](../../../docs/testing.md) §2 (layers), §4 (analytics), §6 (persistence), §7 (API and UI).
- [AGENTS.md](../../../AGENTS.md): context layout, naming, "one class per file" in `domain/`, `application/` and `infrastructure/`, migration numbering.

Key code to consider:

- Event consumed: [BenchmarkResultCompletedDomainEvent.ts](../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent.ts). Its payload already carries `resultId`, `benchmarkId`, `benchmarkStartedAt`, `modelId`, `providerId`, both name snapshots, `status`, `ttftMs`, `totalMs`, `generationTps`, `inputTokens`, `outputTokens`, `usageSource`, `estimatedCost { amount, state, reason }` and `revision`. It does NOT carry provider-reported cost, which matches the spec.
- Event bus: [InMemoryAsyncEventBus.ts](../../../src/contexts/arena/shared/infrastructure/eventBus/inMemory/InMemoryAsyncEventBus.ts) (at-most-once, subscriber failures are logged, publisher never rejected) and the non-generic [DomainEventSubscriber.ts](../../../src/contexts/arena/shared/domain/eventBus/DomainEventSubscriber.ts).
- Composition: [container.ts](../../../src/composition/container.ts). `InterruptedBenchmarksRecoverer` runs inside `createContainer`; the analytics rebuilder must run right after it. The container is lazy (built on the first request), which is the current behavior for recovery too; this stays a known risk already recorded in spec 006 §8.
- Migrations: `migrations/0001` to `0005` exist; [Database.ts](../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database.ts) must gain the `analytics_samples` table type. Migrations are applied manually with `npm run db:migrate`.
- Benchmark persistence: `benchmark_results` has NO `provider_id` column; reconciliation must derive `provider_id` from `models.provider_id` via `model_id` (immutable in `Model.update`). A null `model_id` yields a null `provider_id`.
- Recovery is SQL-only and publishes no events, which is why the rebuilder is required: [InterruptedBenchmarksRecoverer.ts](../../../src/contexts/arena/benchmarking/application/recover/InterruptedBenchmarksRecoverer.ts).
- HTTP pattern to copy: [pages/api/benchmarks/index.ts](../../../src/pages/api/benchmarks/index.ts) with [errorResponse.ts](../../../src/pages/api/admin/providers/errorResponse.ts) (Zod strict query parsing, 422 with field errors, domain error mapping).
- Frontend: [analytics.astro](../../../src/pages/analytics.astro) mounts [AnalyticsApp.tsx](../../../src/ui/screens/analytics/AnalyticsApp.tsx), which is still mock-backed (`src/ui/data/mockCatalog.ts`, `src/ui/data/mockHistory.ts`, client-side aggregation in [analyticsAggregates.ts](../../../src/ui/domain/analyticsAggregates.ts) with a nearest-rank percentile in [statistics.ts](../../../src/ui/domain/statistics.ts) that conflicts with the required linear interpolation). Phase 3 replaces all of it with the API.
- E2E boot: `tests/setup/standaloneServer.ts` builds the app, migrates a temp sqlite DB and runs the standalone server; `tests/support/testServer.ts` exposes `arenaBaseUrl()` and `testDatabasePath()`.
- Conventions to honor: typed domain errors (one named class per failure mode, e.g. `InvalidAnalyticsDateRange`), no comments in `src` domain/application code (context lives in names and docs), one class per file, decimal costs as canonical strings with `decimal.js-light`.

## Phases

### Phase 1: Live projection and models aggregates API

Vertical slice: when a benchmark result reaches a terminal state, its sample is projected into `analytics_samples` and `GET /api/analytics/models` returns the aggregates. Reconciliation of pre-existing history comes in Phase 2, so after this phase only results completed after the deploy appear.

Public contracts created in this phase:

- Database schema: `analytics_samples` per [persistence.md](../../../docs/persistence.md) §3.6.
- Application services:
  - `ResultSampleProjector.on(event: DomainEvent): Promise<void>` (subscriber of `benchmarking.benchmark-result.completed`).
  - `ModelAggregatesSearcher.execute(query: { from?: string; to?: string; providerId?: string; modelId?: string }): Promise<AnalyticsSearchResult>` returning `{ filters, overall, models: ModelAggregate[] }`.
- HTTP: `GET /api/analytics/models` response resource (normalized filters, overall attempt/result counts, one aggregate per model with reliability, performance, usage and cost summaries, each with sample and missing counts; decimal costs as strings; unknown values as `null`).
- Test suites: analytics domain unit tests, projection unit tests, analytics persistence integration tests, `tests/http/analytics.e2e.test.ts`.
- Spec edit: align [docs/specs/006-analytics.md](../../../docs/specs/006-analytics.md) §4.2 with the non-generic subscriber.

To-do actions:

- [x] Create `migrations/0006_create_analytics_samples.ts` (following the raw `db.schema` + `sql` CHECK style of 0001-0005): `result_id` text PK, `benchmark_id` not null, `benchmark_started_at` not null, `model_id` nullable, `provider_id` nullable, `provider_name_snapshot` not null, `model_display_name_snapshot` not null, `status` not null with CHECK restricted to `succeeded | failed | timed_out | interrupted`, `error_category` nullable, `ttft_ms`, `total_ms`, `generation_tps`, `input_tokens`, `output_tokens` nullable, `estimated_cost_usd` nullable, `cost_state` not null with CHECK `calculated | unavailable`, `source_revision` integer not null, `projected_at` not null. Indexes on `benchmark_started_at`, `(model_id, benchmark_started_at)`, `(provider_id, benchmark_started_at)` and `status`. No FK pointing at benchmark tables.
- [x] Add the `analytics_samples` table type to [Database.ts](../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database.ts).
- [x] Create the analytics domain in `src/contexts/arena/analytics/domain/`, one class per file: `AnalyticsSample`, `AnalyticsFilters` (validates `from < to`, throws `InvalidAnalyticsDateRange`), `AnalyticsSampleRepository` port (`upsert`, `upsertMany`, `search`), `Percentile` with `linearInterpolation(values, q)` exactly per analytics.md §5 (sort, `h = (n - 1) * q`, interpolate, `null` for empty), `ReliabilitySummary` (attempts, successes, failures, rates in 0-1 or `null` at zero attempts, timeout and rate-limit counts), `PerformanceSummary` (min, max, mean, p50, p95 over the known metric population, with `knownCount` and `missingCount`), `UsageSummary` (input/output totals and missing counts), `CostSummary` (known total as decimal string, mean per successful known cost with its denominator, unavailable count), `ModelAggregate`, `AnalyticsCalculator` (pure grouping and aggregation, deterministic ordering by model display name, then provider name, then model ID, all stable error categories present with zero counts, provider-reported cost never read), `InvalidAnalyticsDateRange`.
- [x] Implement `SqliteAnalyticsSampleRepository` in `src/contexts/arena/analytics/infrastructure/persistence/sqlite/`: upsert by `result_id` guarded by `source_revision` (a write with a lower or equal revision is ignored), `upsertMany` in one transaction with the same guard, and `search` composing `from` (inclusive), `to` (exclusive), `providerId` and `modelId` with AND over the indexed columns.
- [x] Implement `ResultSampleProjector` in `src/contexts/arena/analytics/application/project/`: implements the existing non-generic `DomainEventSubscriber`, `subscribedTo()` returns `['benchmarking.benchmark-result.completed']`, narrows the payload internally, skips non-terminal statuses, maps the payload to one `AnalyticsSample` and upserts it; any failure is logged and never rethrown so the publisher is not rejected.
- [x] Implement `ModelAggregatesSearcher` in `src/contexts/arena/analytics/application/search/`: normalizes dates to UTC, loads filtered samples via the repository, runs `AnalyticsCalculator`, returns normalized filters plus overall counts and the model aggregates; samples with a null `model_id` are excluded from per-model groups but counted in overall totals.
- [x] Create `src/pages/api/analytics/models.ts` with `export const prerender = false`: Zod strict query validation of `from`, `to`, `providerId`, `modelId`; an inverted or invalid range returns 422 with field errors via the shared error envelope; unknown provider or model IDs return an empty collection; the resource never includes provider-reported cost, benchmark text or raw provider payloads.
- [x] Wire the subscriber in [container.ts](../../../src/composition/container.ts): `eventBus.subscribe(new ResultSampleProjector(...))` alongside the existing subscribers.
- [x] Update [docs/specs/006-analytics.md](../../../docs/specs/006-analytics.md) §4.2: the projector implements the shared non-generic `DomainEventSubscriber` and narrows the `BenchmarkResultCompletedDomainEvent` payload internally (agreed decision; specs are otherwise append-only, this is the alignment the user requested).
- [x] Add unit tests `tests/contexts/arena/analytics/domain/*.test.ts` covering: percentile `n = 0` and `n = 1`; hand-computed even and odd p50/p95 with interpolation; mean/min/max over the known population only; reliability over all attempts with `null` rates at zero attempts; performance restricted to successful results (a failed result with a TTFT does not enter percentiles); token totals including genuine usage from partial failures with separate missing counts; cost totals and the successful-known-cost mean with its denominator; every error category present with zero counts; provider-reported cost never affecting aggregates; deterministic ordering for equal display names.
- [x] Add projection unit tests `tests/contexts/arena/analytics/application/project/*.test.ts` covering: one terminal event inserts one sample; a duplicate event is idempotent; an older revision does not overwrite a newer sample; a failing projection does not reject the publisher; non-terminal statuses are never projected.
- [x] Add persistence integration tests `tests/contexts/arena/analytics/infrastructure/persistence/sqlite/*.integration.test.ts` (temp sqlite per test, `createMigrator(db).migrateToLatest()`): migration 0006 applies after 0005 and records all six; `status` and `cost_state` CHECKs reject invalid values; indexed filters return the expected samples for a multi-model, multi-date fixture; decimal cost strings round-trip exactly; close/reopen retains the projection.
- [x] Add `tests/http/analytics.e2e.test.ts`: seed `analytics_samples` rows directly into the e2e sqlite DB through `testDatabasePath()`, then assert the response shape (normalized filters, overall counts, one aggregate per model), `from` inclusive and `to` exclusive at the exact boundary, provider and model filters composing with AND, 422 on an inverted range, an empty collection for unknown ids, reliability-only data (null performance) for a model with attempts but no successes, and no secrets or benchmark text anywhere in the response.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2: Startup reconciliation

Vertical slice: existing terminal history (including results interrupted and recovered at startup) appears in analytics without re-running anything. Deleting the projection and restarting restores the same aggregates.

Public contracts created in this phase:

- Application service: `TerminalBenchmarkSamplesFinder.execute(): Promise<TerminalBenchmarkSample[]>` in the `benchmarking` context, backed by a new domain query port `TerminalBenchmarkSampleQuery` (terminal results only, with the projection field list, provider_id derived from the model reference, never exposing credentials or raw responses).
- Application service: `AnalyticsProjectionRebuilder.execute(): Promise<void>` (idempotent, revision-guarded).
- Test suites: rebuild integration tests and finder unit tests.

To-do actions:

- [x] Define the `TerminalBenchmarkSampleQuery` port in `src/contexts/arena/benchmarking/domain/` and the `TerminalBenchmarkSample` type with exactly the fields the projection needs (result id, benchmark id, benchmark started at, model id, provider id derived from `models.provider_id` via `model_id`, both name snapshots, status, error category, metrics, usage, estimated cost string and state, revision). No response text, no credentials, no raw payloads.
- [x] Implement `SqliteTerminalBenchmarkSampleQuery` in `src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/`: selects terminal results (`succeeded`, `failed`, `timed_out`, `interrupted`) left-joining `models` for `provider_id`, with deterministic ordering (e.g. `created_at, id`).
- [x] Implement `TerminalBenchmarkSamplesFinder` in `src/contexts/arena/benchmarking/application/find/` calling the query port.
- [x] Implement `AnalyticsProjectionRebuilder` in `src/contexts/arena/analytics/application/rebuild/`: calls the finder, maps samples, `upsertMany` (revision guard makes a second run a no-op), logs progress, and never fails container creation.
- [x] Wire the rebuilder in [container.ts](../../../src/composition/container.ts) immediately after `InterruptedBenchmarksRecoverer.execute()`, so recovered interrupted results are projected on the same startup pass. The container is lazy, so reconciliation happens on the first request, exactly like recovery today; keep this consistent with the risk already noted in spec 006 §8.
- [x] Add reconciliation integration tests `tests/contexts/arena/analytics/application/rebuild/*.integration.test.ts`: missing samples are inserted from the benchmarking query; existing samples are updated only by a newer revision; running reconciliation twice leaves the same row count; interrupted results recovered at startup appear in the projection; a sample with a null model reference is retained in overall counts.
- [x] Add a unit test for `TerminalBenchmarkSamplesFinder` with a mocked query port.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 3: Real /analytics UI

Vertical slice: the `/analytics` page stops being a mock and renders live aggregates with working filters, accessible table and all shared states.

Public contracts created or modified in this phase:

- UI API client: `fetchAnalyticsModels(query)` in `src/ui/api/client.ts` plus its mapper, preserving decimal costs as strings.
- UI copy (shown to end users): loading, error-with-retry, empty-with-recovery, invalid-date-range, no-successful-results and no-price explanatory states.
- Test suites: UI extracted-logic unit tests and an updated `tests/http/analyticsPage.e2e.test.ts`.
- Deleted contracts: the mock-backed analytics data flow (`mockCatalog`/`mockHistory` usage and the client-side aggregation in `src/ui/domain/analyticsAggregates.ts` and the nearest-rank percentile usage from `src/ui/domain/statistics.ts` in the analytics screen).

To-do actions:

- [x] Add `fetchAnalyticsModels` and its resource mapper to [client.ts](../../../src/ui/api/client.ts), mapping `AnalyticsModelAggregateResource` for the screen (decimal costs stay strings, null stays null).
- [x] Rework [AnalyticsApp.tsx](../../../src/ui/screens/analytics/AnalyticsApp.tsx) to fetch `GET /api/analytics/models` with SWR following the `HistoryApp` pattern, and remove the mock data flow from the analytics screen: no `mockCatalog`, no `buildHistory`, and no client-side aggregation (delete the analytics usage of `analyticsAggregates.ts` and the nearest-rank `percentile` from the analytics path; the server is authoritative).
- [x] Derive provider and model filter options from an initial unfiltered aggregates fetch (distinct providers and models present in the response, with their historical labels, so deactivated models stay visible). Changing the provider limits model options but keeps the applied model filter visible until the user confirms the change (no silent discard).
- [x] Convert date-only input to explicit UTC day boundaries before calling the API: `from` becomes the inclusive start of the day and `to` the exclusive start of the next day; show a clear error state when the range is inverted.
- [x] Rework [AnalyticsScreen.tsx](../../../src/ui/screens/analytics/AnalyticsScreen.tsx) into an accessible table per frontend.md §5 and §8: one row per model with attempts, successes, failures, success/error rate, timeout and rate-limit counts, mean/p50/p95 for TTFT, total time and generation tokens/s, token totals with missing counts, known cost total, mean known cost per successful result and unavailable-cost count; every aggregate shows its sample count; percentiles on small samples are labelled descriptive, not statistically robust; `null` renders the explicit unavailable marker (the existing `PENDING_VALUE` dash), never `0`; tables scroll inside their container with no page-level horizontal scroll; keyboard navigation works.
- [x] Implement the shared states with distinct copy and a recovery action: initial loading, error with a retry of the UI request, empty results, no successful results, no prices, and invalid date range.
- [x] Format costs from decimal strings with a `formatUsdRate`-style helper (never parse through `Number`), keep units visible next to every metric, and make token counts locale-aware.
- [x] Update `tests/http/analyticsPage.e2e.test.ts` to assert the real page content (headings, filter labels, table headers) instead of the current mock assertions.
- [x] Add UI extracted-logic unit tests: provider change limiting model options without dropping an applied model filter, date-range validation with UTC day boundaries, and the null-not-zero rendering helpers.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

## Next step

All phases are complete: live projection, startup reconciliation and the real `/analytics` UI are in place.

Aggregates worth trusting, projected by 🐢 💨 📊 ♻️ 🏁 (Turbotuga™ delivers the full read model, [Codely](https://codely.com)'s mascot)
