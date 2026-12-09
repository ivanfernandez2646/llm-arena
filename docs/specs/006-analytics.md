# Spec 006 — Analytics

## 1. Goal and visible outcome

The operator can open `/analytics`, filter by date range, provider and model, and compare per-model reliability, TTFT, total time, generation throughput, token usage and known estimated cost, with the sample count beside every aggregate.

Analytics is an event-driven read model: terminal benchmark results are projected into its own table and aggregated on read. It never queries benchmark tables directly and never treats an unknown value as zero.

## 2. In scope / out of scope

In scope:

- Migration `0006_create_analytics_samples`.
- `analytics` domain: sample projection, rich `ModelAggregate`, exact percentile algorithm, reliability/performance/usage/cost summaries and filters.
- Projection subscriber for `BenchmarkResultCompletedDomainEvent` with revision-guarded upserts.
- Startup reconciliation through a `benchmarking` application use case.
- `GET /api/analytics/models`.
- `/analytics` filters and an accessible aggregate table.
- Unit, projection, persistence, end-to-end and UI tests.

Out of scope:

- Charts; the table is mandatory and charts are optional.
- Pre-aggregated or approximate-percentile tables.
- Provider-reported cost in aggregates.
- Retention, archival, warehouse or external analytics services.
- Backfilling estimated cost for runs that had no price; snapshots stay authoritative.
- Live provider calls of any kind.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [analytics.md](../analytics.md) | §1 goals, §2 dataset and filters, §3 populations, §4 reliability, §5 performance and percentiles, §6 usage and cost, §7 result contract, §8 empty and partial data, §9 evolution |
| [pricing.md](../pricing.md) | §4 calculation, §5 availability, §6 provider-reported cost, §7 aggregation |
| [domain-model.md](../domain-model.md) | §2.5 result fields, §3 Optional measurement and ProviderReportedCost, §6 event projection |
| [persistence.md](../persistence.md) | §3.6 `analytics_samples`, §4 integrity, §9 analytics access |
| [api.md](../api.md) | §1 conventions, §2 error envelope, §6 analytics |
| [frontend.md](../frontend.md) | §5 analytics, §7 shared states, §8 accessibility |
| [architecture.md](../architecture.md) | §4 process model, §5 module boundaries |
| [requirements.md](../requirements.md) | REQ-ANA-01 to REQ-ANA-04, REQ-MET-04, REQ-MET-07 |
| [testing.md](../testing.md) | §2 layers, §4 analytics, §6 persistence, §7 API and UI |

## 4. Contract

### 4.1 Migration `0006_create_analytics_samples`

Creates `analytics_samples` exactly as specified in [persistence.md](../persistence.md) §3.6. It is a derived read model owned by `analytics`; no foreign key points at benchmark tables and no code outside `analytics` writes it.

`status` is restricted to terminal values. Rows are upserted by `result_id` and guarded by `source_revision`: a write with a lower or equal revision is ignored.

### 4.2 Projection flow

`benchmarking` gains `application/find/TerminalBenchmarkSamplesFinder.ts` and a domain query port implemented by `infrastructure/persistence/sqlite/SqliteTerminalBenchmarkSampleQuery.ts`. It returns only terminal results with the fields required by the projection and never exposes credentials or raw responses.

`analytics` writes its projection in two ways:

1. **Live:** `application/project/ResultSampleProjector.ts` implements the shared non-generic `DomainEventSubscriber`, narrows the `BenchmarkResultCompletedDomainEvent` payload internally and upserts one sample per terminal event.
2. **Reconciliation:** `application/rebuild/AnalyticsProjectionRebuilder.ts` runs at startup, after interrupted results have been recovered, calls `TerminalBenchmarkSamplesFinder` and upserts every terminal sample. Running it twice is a no-op.

Rules:

- Only terminal results are projected: `succeeded`, `failed`, `timed_out`, `interrupted`.
- `provider_id` comes from the event at completion and from the model reference during reconciliation.
- The event bus is at-most-once; a failed projection is logged and left to the next reconciliation, and it never fails the benchmark commit.
- The projection is rebuildable and never authoritative. If it is deleted, reconciliation restores all terminal samples.
- Provider-reported cost is deliberately not stored in the projection because it is never aggregated.

### 4.3 Domain

`contexts/arena/analytics/domain/`:

| File | Responsibility |
| --- | --- |
| `AnalyticsSample.ts` | One projected terminal result with its snapshots and metrics. |
| `AnalyticsFilters.ts` | `from`, `to`, `providerId`, `modelId`; validates `from < to`. |
| `AnalyticsSampleRepository.ts` | Port: `upsert(sample)`, `upsertMany(samples)`, `search(filters)`. |
| `Percentile.ts` | Exact linear-interpolation percentile. |
| `ReliabilitySummary.ts` | Attempts, successes, failures, rates and category counts. |
| `PerformanceSummary.ts` | Min, max, mean, p50, p95, known and missing counts. |
| `UsageSummary.ts` | Input/output totals and missing counts. |
| `CostSummary.ts` | Known total, mean per successful known cost and unavailable count. |
| `ModelAggregate.ts` | Rich read model combining the summaries for one model. |
| `AnalyticsCalculator.ts` | Pure grouping and aggregation over samples. |
| `InvalidAnalyticsDateRange.ts` | Domain validation error. |

`Percentile.linearInterpolation(values, q)` implements [analytics.md](../analytics.md) §5 exactly:

1. Sort ascending.
2. `h = (n - 1) × q`.
3. `lower = floor(h)`, `upper = ceil(h)`, `fraction = h - lower`.
4. Return `x[lower] + (x[upper] - x[lower]) × fraction`.
5. Return `null` for `n = 0`.

Aggregation rules:

- **Attempt population:** every projected terminal sample after filters.
- **Successful population:** `status = succeeded`.
- **Known metric population:** samples with a non-null value for that metric; each aggregate reports `knownCount` and `missingCount`.
- **Known usage/cost population:** samples with genuinely reported usage or a calculated cost, including partial failures when the value exists.
- Rates are `null` when attempts are zero and otherwise ratios in `0–1`.
- `failures = attempts - successes`; timeouts and interruptions are included in failures and also reported separately.
- Every stable error category is present in the response, including zero counts.
- Token totals include any terminal result with genuinely reported usage.
- Total cost sums known estimated costs as decimal strings; the mean uses only successful results with known cost and reports its denominator.
- Provider-reported cost is never read by the calculator.
- Deterministic ordering: model display name, then provider name, then model ID.

### 4.4 Application

`contexts/arena/analytics/application/`:

```text
search/ModelAggregatesSearcher.ts
project/ResultSampleProjector.ts
rebuild/AnalyticsProjectionRebuilder.ts
```

- `ModelAggregatesSearcher` normalizes dates to UTC, loads filtered samples, calls `AnalyticsCalculator` and returns normalized filters plus the model aggregates.
- Date-only UI input is converted to an explicit UTC day boundary before reaching the use case.
- Samples with a null `model_id` are excluded from per-model groups and counted in the overall totals; this is an edge case only reachable after a hard delete, which the MVP does not expose.
- The searcher never touches benchmarking infrastructure or tables.
- Composition wires the subscriber and runs the rebuilder after startup recovery.

### 4.5 HTTP contract

`GET /api/analytics/models` implements [api.md](../api.md) §6:

Query parameters:

| Parameter | Rules |
| --- | --- |
| `from` | Optional inclusive UTC instant. |
| `to` | Optional exclusive UTC instant. |
| `providerId` | Optional; copied organizational reference. |
| `modelId` | Optional; copied organizational reference. |

- Filters compose with AND.
- An inverted or invalid range returns `422` with field errors.
- Unknown provider or model IDs return an empty collection, not `404`.
- The response contains normalized filters, overall attempt/result counts and one aggregate per model with reliability, performance, usage and cost summaries, each with its sample and missing counts.
- No provider call, benchmark text or raw provider payload is returned.

### 4.6 Frontend

- `/analytics` exposes date-range, provider and model filters. Changing the provider limits model options to that provider without silently discarding an applied model filter until the user confirms.
- An accessible table renders one row per model with attempts, successes, failures, success/error rate, timeout and rate-limit counts, mean/p50/p95 for TTFT, total time and generation tokens/s, token totals and missing counts, known cost total, mean known cost per successful result and unavailable-cost count.
- Every aggregate shows its sample count; percentiles on small samples are labelled descriptive, not statistically robust.
- `null` renders as an explicit unavailable marker, never `0`.
- Provider-reported cost is not shown in aggregates.
- Empty results, no successful results, no prices and invalid date ranges each have a distinct explanatory state with a recovery action.
- Charts are optional; any chart must keep an equivalent table and show units.
- Units and locale formatting are presentation-only; raw decimal values stay in the API.
- Accessibility and responsive behavior follow [frontend.md](../frontend.md) §8.

## 5. Invariants

- Analytics never reads `benchmarks` or `benchmark_results` directly and never imports another context's infrastructure.
- The projection contains terminal results only and is derived; deleting and rebuilding it loses no authority.
- A stale or duplicate event never overwrites a newer sample revision.
- Unavailable metrics are excluded from their aggregate and counted separately; they are never coerced to zero.
- Successful-only performance populations are separate from all-attempt reliability populations.
- Percentiles use the exact interpolation algorithm and always report `n`.
- Estimated cost sums and means use decimal arithmetic; provider-reported cost never enters them.
- Deactivated models and models without prices remain visible with their historical labels.
- Filters compose with AND and never change the underlying snapshot values.
- Historical samples keep their original provider/model labels after catalog edits.

## 6. Required test scenarios

**Percentile and calculator** (`tests/contexts/arena/analytics/domain/*.test.ts`):

- `n = 0` returns `null`; `n = 1` returns the singleton.
- Known even and odd datasets match hand-computed p50 and p95 with interpolation.
- Mean, min and max use only the known metric population.
- Reliability excludes no terminal result and computes rates from attempts.
- Performance uses only successful results; a failed result with a valid TTFT does not enter TTFT percentiles.
- Token totals include genuine usage from partial failures; missing counts are separate.
- Cost total sums known decimals; mean per successful known cost reports its denominator; unavailable count is separate.
- Every error category is present with zero counts.
- Provider-reported cost never affects any aggregate.
- Ordering is deterministic for equal display names.

**Projection** (`tests/contexts/arena/analytics/application/project/*.test.ts`):

- A terminal event inserts one sample.
- A duplicate event is idempotent.
- An older revision does not overwrite a newer sample.
- A failed projection does not reject the publisher.
- Non-terminal statuses are never projected.

**Reconciliation** (`tests/contexts/arena/analytics/application/rebuild/*.integration.test.ts`):

- Missing samples are inserted from the benchmarking query.
- Existing samples are updated only by a newer revision.
- Running reconciliation twice leaves the same row count.
- Interrupted results recovered at startup appear in the projection.
- A sample with a null model reference is retained in overall counts.

**Persistence** (`tests/contexts/arena/analytics/infrastructure/persistence/sqlite/*.integration.test.ts`):

- Migration `0006` applies after `0005` and records all six.
- `status` and `cost_state` checks reject invalid values.
- Indexed filters return the expected samples for a multi-model, multi-date fixture.
- Decimal cost strings round-trip exactly.
- Close/reopen retains the projection.

**HTTP** (`tests/http/analytics.e2e.test.ts`):

- The response contains normalized filters, overall counts and one aggregate per model.
- `from` is inclusive and `to` exclusive at the exact boundary.
- Provider and model filters compose with AND.
- An inverted range returns `422`; unknown filters return an empty collection.
- A model with attempts but no successes returns reliability data and null performance aggregates.
- Response values match the domain fixtures and never contain secrets or benchmark text.

**UI** (extracted logic `.test.ts` plus manual checks):

- Provider change limits model options without silently dropping an applied model filter.
- Empty, invalid-range, no-success and no-price states explain recovery.
- Unavailable values are not rendered as zero; sample counts are visible.
- Table units, keyboard navigation and responsive scrolling hold.

## 7. Definition of done

- Terminal benchmark results appear in `/analytics` after completion, and historical results appear after startup reconciliation.
- Filters, populations, percentiles, counts and decimal costs match [analytics.md](../analytics.md) exactly.
- Deleting the projection and restarting rebuilds the same aggregates.
- No query touches benchmark tables from the analytics context.
- Typecheck and all relevant suites pass with reported output.
- No test calls a real provider.

## 8. Risks and open decisions

- The in-process bus is at-most-once. A lost projection event leaves analytics stale until the next restart. Confirm whether a periodic reconciliation, an on-demand rebuild or a maintenance command is required before release.
- Reconciliation reads terminal samples through a `benchmarking` use case; confirm the projection field list is frozen before slice 006, because slice 003 events must carry every field.
- `provider_id` for reconciled samples is derived from the model reference because `benchmark_results` stores only the provider name snapshot; confirm this is sufficient for historical filtering.
- Samples with a null `model_id` are counted overall but not grouped; the MVP exposes no hard delete, so this is a defensive edge case.
- Reconciliation is synchronous at startup and may delay readiness on a large history; the target dataset is modest.
- Percentiles on small samples are descriptive only; the UI must not imply statistical confidence.
- Sorting by a metric is optional and undefined in the MVP; if added, null values sort last with a deterministic tie-breaker.
- Date-only filter inputs depend on the server timezone assumption used to build UTC day boundaries; confirm the operator's timezone policy.
