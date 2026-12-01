# Analytics Specification

## 1. Goals

Analytics answers a small set of practical questions from persisted benchmark results:

- Which models are usually cheapest and fastest?
- How consistent are their latency and throughput?
- How often do they fail, time out or hit rate limits?
- How much token usage and estimated cost has been observed?

The MVP keeps a local, event-driven read model of terminal benchmark samples and computes aggregates from it on demand. The read model is updated when a result reaches a terminal state and is reconciled idempotently at startup. It is not a warehouse, an external analytics service or a table of pre-computed aggregates: percentiles and distributions always come from individual samples.

## 2. Dataset and filters

The source is the `analytics_samples` projection defined in [persistence.md](persistence.md) §3.6: one row per terminal `BenchmarkModelResult`, carrying the metrics and the historical catalog/price snapshots needed for aggregation.

The projection is fed by `BenchmarkResultCompletedDomainEvent`, published after the terminal commit. Analytics never reads `benchmarks` or `benchmark_results` directly and never imports another context's infrastructure. A startup reconciliation through a `benchmarking` application use case rebuilds missing samples, so an event lost by the in-process bus cannot leave analytics permanently incomplete.

Filters:

- `from`: inclusive UTC benchmark start instant.
- `to`: exclusive UTC benchmark start instant. Date-only UI input is converted to an explicit UTC day boundary.
- `providerId`: original model's provider reference, taken from the sample projection.
- `modelId`: original model reference, taken from the sample projection.

Filters compose with AND. Results are grouped by original model ID and use historical display snapshots for labels. Deactivated models remain visible in analytics.

Only terminal results participate in aggregate calculations. Running/pending counts may be returned separately for context but never enter percentiles or reliability rates.

## 3. Populations

Keeping populations separate prevents misleading averages:

- **Attempt population**: every terminal result after filters. Used for reliability and missing-data counts.
- **Successful population**: terminal results with status `succeeded`. Used for TTFT, total-time and throughput distributions.
- **Known metric population**: the subset of a population for which that metric is non-null. Each aggregate reports its count.
- **Known usage/cost population**: terminal results with the relevant provider usage or calculated cost, including partial failures when those values genuinely exist.

No unavailable metric is converted to zero.

## 4. Reliability measures

For each model:

```text
attempts            = count(attempt population)
successes           = count(status = succeeded)
timeouts            = count(status = timed_out)
failures            = attempts - successes
success_rate        = successes / attempts
error_rate          = failures / attempts
timeout_rate        = timeouts / attempts
rate_limit_count    = count(error_category = rate_limit)
interrupted_count   = count(status = interrupted)
```

Rates are null when `attempts = 0`. API responses return ratios in the range 0–1; the UI formats percentages. `failures` includes timeouts and interruptions, so category counts are explanatory breakdowns rather than additional attempts.

Optional error-category counts should include all stable categories defined in [domain-model.md](domain-model.md), even when zero, to keep UI rendering predictable.

## 5. Performance measures

For TTFT, total response time and generation tokens/s, calculate over the successful known-metric population:

- Minimum and maximum.
- Arithmetic mean.
- p50 and p95.
- Known-value count and missing-value count.

Durations are returned in milliseconds and throughput in output tokens per second. Rounding is presentation-only.

### Percentile algorithm

Use linear interpolation between closest ranks:

1. Sort the valid values ascending: `x[0] ... x[n-1]`.
2. For quantile `q`, calculate `h = (n - 1) × q`.
3. Let `lower = floor(h)`, `upper = ceil(h)` and `fraction = h - lower`.
4. Return `x[lower] + (x[upper] - x[lower]) × fraction`.
5. Return null when `n = 0`.

This exact algorithm keeps API results reproducible across SQLite versions. Always show `n`; percentiles on small samples are descriptive, not statistically robust guarantees.

## 6. Usage and cost measures

For each model, return:

- Total known input tokens and output tokens.
- Count of results missing each usage dimension.
- Total known estimated cost as a decimal string.
- Mean known estimated cost per **successful** result with known cost, plus its denominator.
- Count of terminal results with unavailable cost.
- Provider-reported cost per result is auxiliary and never aggregated; it keeps its original unit.

Token totals include any terminal result with genuinely reported usage, including a failed/partial result. The mean-cost-per-success denominator deliberately differs from the cost-total population; both are labelled to avoid false comparisons.

Cost arithmetic follows [pricing.md](pricing.md). Historical snapshots are used directly; current catalog prices are never substituted.

## 7. Result contract

The analytics response contains:

- Normalized filter values.
- Overall attempt and result counts.
- One aggregate object per model with historical provider/model labels.
- Every metric value plus its sample/missing counts.
- Error-category counts.
- Deterministic ordering: model display name, then provider name, then model ID for ties.

Sorting by a metric is optional in the initial UI. If added, null aggregates sort last and the API uses a deterministic tie-breaker.

## 8. Empty and partial data

- No matching attempts returns an empty model collection, not an error.
- A model with attempts but no successful results still appears with reliability data and null performance aggregates.
- A model with no prices still appears with cost unavailable counts.
- The UI must not rank a model as cheapest or fastest because unknown values were treated as zero.

## 9. Performance and evolution

Initial analytics may sort metric arrays in application memory because the product targets a local, modest history. Queries filter the `analytics_samples` projection by indexed columns and load only the required metric columns. Record query assumptions in tests with a representative multi-model dataset.

Materialized aggregates, approximate percentiles, background rollups and retention policies are future optimizations only after measured need. Any such change must preserve the definitions above. If aggregate tables are added, they remain derived read models and the individual samples stay authoritative.

## 10. Relationship to the live comparison

The current comparison displays raw per-result metrics; analytics displays aggregates over terminal history. Both consume the same persisted measurements and formatting rules. Browser-calculated benchmark metrics are never inserted into analytics.
