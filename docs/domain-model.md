# Domain Model

## 1. Purpose

This document defines the business concepts and invariants. It is a logical model, not SQL DDL or an instruction to create a database schema during Phase 0. Persistence representation is specified separately in [persistence.md](persistence.md).

All IDs are opaque generated identifiers. All wall-clock timestamps are UTC instants. Durations use integer milliseconds; calculations may use higher-resolution monotonic readings internally before serialization.

## 2. Entities

### 2.1 Provider

An OpenAI-compatible service through which models are executed.

| Conceptual field | Meaning |
| --- | --- |
| `id` | Stable internal identifier. |
| `name` | Unique operator-facing provider name. |
| `base_url` | Server-only root URL for the provider's OpenAI-compatible endpoints. |
| `protocol` | Initially fixed to `openai_chat_completions`; stored explicitly so snapshots remain interpretable. |
| `api_key_env` | Name of the server environment variable containing the credential, never the credential itself. |
| `send_session_header` | Whether to send a stable session identifier header with each attempt. |
| `active` | Whether new models/benchmarks may use this provider. |
| `created_at`, `updated_at` | Administrative audit timestamps. |

Invariants:

- Provider names are unique after trimming and ignoring case.
- `base_url` is an absolute HTTPS URL outside explicitly configured local development exceptions.
- `api_key_env` is a valid environment-variable identifier and is never resolved by browser-facing code.
- `send_session_header` is a generic capability; it does not encode a provider name or credential.
- Deactivation does not remove the provider or any historical result.

### 2.2 ProviderModel

A model exposed by a provider and selectable for benchmarks.

| Conceptual field | Meaning |
| --- | --- |
| `id` | Stable internal identifier used by the API. |
| `provider_id` | Owning provider. |
| `display_name` | Operator-facing name. |
| `external_model_id` | Exact identifier sent to the provider. |
| `active` | Availability for new benchmarks. |
| `created_at`, `updated_at` | Administrative audit timestamps. |

Invariants:

- `external_model_id` is unique within a provider.
- A model is selectable only when both it and its provider are active.
- Renaming or deactivating a model does not modify historical snapshots.

### 2.3 ModelPrice

An immutable, manually administered price version.

| Conceptual field | Meaning |
| --- | --- |
| `id` | Stable price-version identifier. |
| `model_id` | Model to which the price applies. |
| `input_usd_per_million` | Non-negative decimal-string rate. |
| `output_usd_per_million` | Non-negative decimal-string rate. |
| `effective_from` | Instant from which the version applies. |
| `source_url`, `note` | Optional provenance supplied by the operator. |
| `created_at` | Administrative creation time. |

Price selection, arithmetic and availability are defined in [pricing.md](pricing.md).

### 2.4 Benchmark

One prompt executed against a selected set of models at a common start instant.

| Conceptual field | Meaning |
| --- | --- |
| `id` | Stable identifier used for history and live reattachment. |
| `prompt` | Original user prompt. |
| `common_settings` | Immutable effective defaults shared by every attempt, including any system prompt and generation defaults. |
| `status` | Aggregate lifecycle state. |
| `started_at` | Wall-clock benchmark creation/start instant used for price selection. |
| `finished_at` | Instant when every attempt reaches a terminal state, or when interruption is reconciled. |

Allowed aggregate states:

- `running`: at least one attempt is non-terminal.
- `succeeded`: every attempt succeeded.
- `partial_failure`: at least one attempt succeeded and at least one failed, timed out or was interrupted.
- `failed`: every attempt reached an unsuccessful terminal state.
- `interrupted`: process recovery established that none of the unfinished attempts can continue and no attempt succeeded. If some succeeded, `partial_failure` is used instead.

A benchmark has one result per selected model. There are no automatic retries or repeated attempts hidden inside a benchmark.

### 2.5 BenchmarkModelResult

The single execution and measurement record for one model within a benchmark.

| Conceptual group | Contents |
| --- | --- |
| Identity | Result ID, benchmark ID and original model ID reference. |
| Catalog snapshot | Provider name/base protocol, model display name and provider-native model ID at launch. Secret fields and credential values are excluded. |
| Price snapshot | Price-version ID and decimal rates when applicable; absence is explicit. |
| Lifecycle | `pending`, `running`, `streaming`, `succeeded`, `failed`, `timed_out` or `interrupted`. |
| Timing | Start/end wall timestamps, monotonic-derived TTFT, total response time and generation throughput. Unavailable values remain null with a reason where useful. |
| Usage | Input/output token counts and whether the provider supplied them. |
| Cost | Estimated-cost decimal string plus availability state/reason. |
| Provider-reported cost | Optional decimal amount and original unit reported by the provider; auxiliary only. |
| Output | Complete or partial text response. |
| Failure | Stable error category, safe message, optional provider HTTP status and provider request ID. |

Terminal states are `succeeded`, `failed`, `timed_out` and `interrupted`. A terminal result cannot return to a non-terminal state.

## 3. Value concepts

### Optional measurement

A measurement is either a valid number (including a genuine zero) or unavailable. It is never represented by zero merely because a provider omitted it. APIs may use `null` plus a documented reason/state.

### CommonSettings

The immutable generation settings applied to all attempts in one benchmark. The initial composer does not expose these as advanced controls. The launch service materializes application defaults into this snapshot so later application upgrades do not make old benchmarks ambiguous.

### ErrorCategory

At minimum:

- `configuration`
- `authentication`
- `rate_limit`
- `timeout`
- `network`
- `provider`
- `invalid_response`
- `interrupted`
- `unknown`

Categories are stable API values. Raw provider payloads are not part of the public domain contract and must not leak credentials or sensitive request data.

### CostValue

A decimal estimated cost with a state such as `calculated` or `unavailable`, and an unavailable reason from [pricing.md](pricing.md). “Estimated” describes its provenance even when token usage itself is exact.

### ProviderReportedCost

An optional decimal amount and unit supplied by the provider for one request, for example `usage.cost`. It is recorded separately from `CostValue`, keeps its original unit and is never converted, substituted or aggregated. Missing provider cost is `null`, not zero.

## 4. Cross-entity invariants

1. A benchmark contains exactly one result for each model selected at launch; later selection changes create a new benchmark.
2. Each selected model appears at most once in a benchmark.
3. Every attempt receives the same prompt and common settings.
4. A result's provider, model, common-settings and price snapshots are fixed before its request starts.
5. Historical results retain a nullable organizational reference to the current model, but their meaning does not depend on that reference remaining active.
6. A result can have partial response text and valid TTFT while being `failed` or `timed_out`.
7. Success-only metrics exclude unsuccessful attempts; reliability metrics include all attempts, as specified in [analytics.md](analytics.md).
8. Provider secrets are not domain data and never appear in snapshots, events, responses or logs.
9. Hard deletion of catalog rows referenced by history is not an initial operation.

## 5. Process recovery

On application startup, results left non-terminal by a previous process are reconciled to `interrupted`; their benchmark aggregate is then recalculated. Existing partial text and measurements are retained. Recovery does not replay provider requests automatically.

## 6. Event projection

Live server-sent events are projections of benchmark/result changes, not separate domain entities. Persisted state remains authoritative; a client reconnecting first receives the persisted snapshot and then current progress. Event payloads use the same public statuses and safe error representation as the REST API.

The analytics sample table is a persisted read model derived from the same terminal events. It is rebuildable, never authoritative and never written by the benchmarking context. Losing a live event delays or omits a projection update until reconciliation, but never changes the benchmark record.
