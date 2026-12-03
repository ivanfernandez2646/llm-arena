# Spec 003 — One Model, End to End

## 1. Goal and visible outcome

The operator can enter a prompt, select one active model and start a benchmark. The server calls the provider's OpenAI-compatible streaming endpoint, persists the attempt and shows TTFT, total time, generation throughput, token usage, estimated cost, optional provider-reported cost and a categorized failure when something goes wrong.

After this slice the full server path exists: HTTP → use case → provider gateway → streamed metrics → SQLite → read model → UI. The first real domain events are published, but live streaming is not shown yet; the operator refreshes the result panel manually.

## 2. In scope / out of scope

In scope:

- Migrations `0004_create_benchmarks` and `0005_create_benchmark_results`.
- `shared` event bus, aggregate root, clock and ID generator ports.
- `benchmarking` domain: benchmark and result aggregates, lifecycle, value objects, metric definitions, errors and repository port.
- `pricing` cost calculation from the immutable price snapshot.
- OpenAI-compatible gateway, SSE parser, usage extraction and error mapping.
- Application use cases: start, run one attempt, complete, find.
- `POST /api/benchmarks` restricted to one model and `GET /api/benchmarks/:id`.
- `/` composer with prompt and single-model selection, plus a manually refreshed result panel.
- Unit, provider-contract, persistence and end-to-end tests with scripted streams.

Out of scope:

- Multiple models in one request, bounded concurrency and queueing; slice 004.
- Server-sent events, live streaming into the browser, reconnection and history pages; slice 004.
- Startup recovery of interrupted results; slice 004.
- Aggregates and percentile analytics; slice 005.
- Automatic retries, repetitions, per-model tuning, system prompts or `max_tokens`.
- Provider discovery, price import and background jobs.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [benchmarking.md](../benchmarking.md) | §1 goals, §2 execution defaults, §3 time points, §4 metrics, §5 streaming parser, §6 lifecycle, §7 failure classification |
| [providers.md](../providers.md) | §2 request contract, §3 streaming and usage, §6 error mapping |
| [pricing.md](../pricing.md) | §3 snapshots, §4 calculation, §5 availability, §6 provider-reported cost |
| [domain-model.md](../domain-model.md) | §2.4 Benchmark, §2.5 BenchmarkModelResult, §3 value concepts, §4 invariants |
| [persistence.md](../persistence.md) | §3.4 `benchmarks`, §3.5 `benchmark_results`, §4 transactions, §5 connection |
| [api.md](../api.md) | §1 conventions, §2 error envelope, §5 benchmarks, §7 health |
| [frontend.md](../frontend.md) | §2 navigation, §3 composer, §7 shared states, §8 accessibility, §9 boundaries |
| [architecture.md](../architecture.md) | §4 process model, §5 module boundaries, §6 execution flow, §7 configuration |
| [testing.md](../testing.md) | §2 layers, §3 deterministic boundaries, §4 metrics and pricing, §5 provider contract, §6 persistence |
| [requirements.md](../requirements.md) | REQ-RUN-01 to REQ-RUN-08, REQ-MET-01 to REQ-MET-07 |

## 4. Contract

### 4.1 Migrations

Creates `benchmarks` and `benchmark_results` exactly as specified in [persistence.md](../persistence.md) §3.4 and §3.5, including every `CHECK`, index and nullable column. No column is added or omitted.

`benchmark_results.error_category` allows `configuration`, `authentication`, `rate_limit`, `timeout`, `network`, `provider`, `invalid_response`, `interrupted` and `unknown`. `usage_source` is `provider_reported` or `none`. `cost_state` is `calculated` or `unavailable`. Snapshot columns are written once before dispatch.

### 4.2 Shared kernel additions

`contexts/arena/shared/domain/`:

| File | Responsibility |
| --- | --- |
| `AggregateRoot.ts` | `record(event)` and `pullDomainEvents()`. |
| `Clock.ts` | `monotonicMs()` and `nowIso()`; injected so tests control time. |
| `UuidGenerator.ts` | `generate(): string`; production uses `crypto.randomUUID()`. |
| `CostValue.ts` | Decimal amount plus `calculated`/`unavailable` state and reason. |
| `eventBus/DomainEvent.ts` | Event name, aggregate ID, occurred-on and payload. |
| `eventBus/EventBus.ts` | `publish(events)` port. |
| `eventBus/DomainEventSubscriber.ts` | `subscribedTo()` and `on(event)`. |

`contexts/arena/shared/infrastructure/`:

- `clock/SystemClock.ts` uses `performance.now()` for monotonic readings and `Date` for wall-clock instants.
- `uuid/CryptoUuidGenerator.ts` wraps `crypto.randomUUID()`.
- `eventBus/inMemory/InMemoryAsyncEventBus.ts` adapts `node:events`; a failing subscriber is logged and isolated and never rejects the publisher.

### 4.3 Benchmark domain

`contexts/arena/benchmarking/domain/`:

| Group | Files |
| --- | --- |
| Aggregates | `Benchmark.ts`, `BenchmarkResult.ts` |
| Identity and input | `BenchmarkId.ts`, `BenchmarkResultId.ts`, `Prompt.ts`, `CommonSettings.ts` |
| Lifecycle | `BenchmarkStatus.ts`, `ResultStatus.ts`, `ErrorCategory.ts` |
| Measurement | `Ttft.ts`, `TotalTime.ts`, `GenerationThroughput.ts`, `TokenUsage.ts`, `MetricsCalculator.ts` |
| Cost | `ProviderReportedCost.ts` |
| Snapshot | `CatalogSnapshot.ts`, `PriceSnapshot.ts` |
| Ports and errors | `BenchmarkRepository.ts`, `ChatCompletionsGateway.ts`, `BenchmarkNotFound.ts`, `InvalidPrompt.ts`, `InvalidBenchmarkTransition.ts` |
| Events | `BenchmarkStartedDomainEvent.ts`, `BenchmarkResultCompletedDomainEvent.ts` |

Rules:

- `Prompt` trims for emptiness but preserves the original non-whitespace content; it enforces `PROMPT_MAX_CHARS`.
- `CommonSettings` is immutable and serialized as validated JSON. Initial value:

```json
{
  "version": 1,
  "stream": true,
  "streamOptions": { "includeUsage": true },
  "systemPrompt": "",
  "temperature": null,
  "maxOutputTokens": null,
  "requestTimeoutMs": 120000
}
```

- No generation field is sent to a provider unless it is present in this snapshot for every attempt.
- Result lifecycle: `pending → running → streaming → succeeded`, with `failed`/`timed_out` reachable from `running`/`streaming`. A terminal state never returns to a non-terminal one.
- With one selected model, aggregate status is `succeeded` when the result succeeds and `failed` when it fails or times out. `running` covers non-terminal.
- `BenchmarkRepository` port: `create(benchmark)` (benchmark plus pending results in one transaction), `find(id)`, `saveResultCheckpoint(result)` and `saveTerminalResult(result, benchmark)`. Implementations live in `infrastructure/persistence/sqlite/SqliteBenchmarkRepository.ts`.

`BenchmarkResultCompletedDomainEvent` carries the full terminal projection needed by later read models: result ID, benchmark ID and start instant, model ID and provider ID references, provider/model display snapshots, terminal status, error category, TTFT, total time, generation throughput, input/output tokens, estimated cost and cost state, and the result revision. It never carries credentials, base URLs or raw provider bodies.

### 4.4 Metrics

`MetricsCalculator` is a pure domain function with no clock of its own; the attempt passes readings:

```text
ttft_ms   = round(tFirst - t0)
total_ms  = round(tEnd - t0)
gen_secs  = (tEnd - tFirst) / 1000
gen_tps   = output_tokens / gen_secs
```

- `t0` is taken immediately before `fetch`, after validation and credential resolution.
- `tFirst` is the first non-empty generated text delta. Role-only deltas, comments, keepalives and usage-only chunks do not set it.
- `tEnd` is the terminal stream state after final usage processing.
- TTFT is `null` when no text arrives. Failed or timed-out results may keep a valid TTFT and partial text.
- `total_ms` for an unsuccessful attempt is terminal elapsed time and is labelled as elapsed, not as a successful response time.
- `gen_tps` is `null` unless the result succeeded, provider output tokens exist and `gen_secs > 0`.
- Wall-clock timestamps never feed duration arithmetic.

### 4.5 Estimated cost

`pricing/domain/CostCalculator.ts` is added and wrapped by `pricing/application/calculate/CostEstimator.ts`, which is the only entry point consumed by `ResultCompleter`. This keeps the cross-context call at the application layer.

- Inputs are the price snapshot rates (decimal strings) and provider-reported usage; arithmetic uses `decimal.js-light`.
- Implements [pricing.md](../pricing.md) §4 exactly, returning an unrounded canonical decimal string.
- Implements the availability table in §5: `missing_price`, `missing_usage`, `no_usage`, or a genuine calculated zero.
- `PriceSnapshot` is resolved by `pricing/application/find/ApplicablePriceFinder` at `benchmark.startedAt`, before dispatch, and stored on the result. A later price change never alters the result.
- Provider-reported cost is captured only when the provider returns a valid amount, keeps its unit (`usd` or `credits`) and is stored separately. It never replaces the estimate and never enters a total.

### 4.6 Provider gateway

`contexts/arena/benchmarking/domain/ChatCompletionsGateway.ts` is the port. `infrastructure/gateway/openai/` contains:

| File | Responsibility |
| --- | --- |
| `OpenAiChatCompletionsGateway.ts` | Builds the request, calls `fetch`, consumes the stream and reports content, usage and errors. |
| `OpenAiRequestMapper.ts` | Maps provider row, model row, prompt and common settings to the documented body and headers. |
| `SseStreamParser.ts` | Incremental UTF-8/SSE decoder with arbitrary chunk boundaries. |
| `ProviderErrorMapper.ts` | Maps transport, HTTP and stream failures to the stable categories. |

Request rules from [providers.md](../providers.md) §2:

- `POST {baseUrl}/chat/completions`, trailing slashes normalized.
- `Authorization: Bearer <process.env[apiKeyEnv]>` resolved at dispatch; missing/empty value fails as `configuration` before any network call.
- `Content-Type`, `Accept: text/event-stream`, `User-Agent: llm-arena/<version>`.
- `x-opencode-session: <benchmarkId>` only when `send_session_header` is true.
- Body: model, one user message with the stored prompt, `stream: true`, `stream_options: { include_usage: true }`.

Parser rules from [benchmarking.md](../benchmarking.md) §5 and [providers.md](../providers.md) §3:

- Handles CRLF/LF, multiline `data:`, comments, keepalives and `[DONE]`.
- Keeps the last valid `usage.prompt_tokens`/`usage.completion_tokens` pair.
- Captures `usage.cost` with its provider unit when valid.
- EOF without a terminal marker is `invalid_response`, never success.
- Malformed usage stays unknown and is never replaced by zero or a chunk count.
- Timeout uses an `AbortController`/`AbortSignal` derived from `REQUEST_TIMEOUT_MS`; abort is `timeout`.
- No response text, authorization header or environment value is logged.

### 4.7 Application flow

`contexts/arena/benchmarking/application/`:

```text
start/BenchmarkStarter.ts      run/AttemptRunner.ts
complete/ResultCompleter.ts    find/BenchmarkFinder.ts
```

1. `BenchmarkStarter` validates the prompt and that the single model and its provider are active, using catalog application use cases.
2. It resolves the price snapshot at `startedAt`, builds catalog and price snapshots and the pending result, and persists the aggregate atomically.
3. It returns the persisted snapshot to the HTTP layer and dispatches the attempt after the transaction commits. A dispatch failure is a result failure, not a rejected start request.
4. `AttemptRunner` moves the result to `running`, takes `t0`, streams, persists throttled partial checkpoints, and forwards final data to `ResultCompleter`.
5. `ResultCompleter` performs one terminal update in a transaction: status, text, timings, usage, cost, error details, `revision = revision + 1`, recomputed benchmark status and benchmark revision. Duplicate terminal completion is a no-op.
6. After commit, the use case publishes `BenchmarkStartedDomainEvent` / `BenchmarkResultCompletedDomainEvent` through the `EventBus`. A subscriber that fails is logged and isolated.
7. `BenchmarkFinder` reads the aggregate and results without calling a provider.

This slice includes `benchmarking/infrastructure/logging/BenchmarkProgressLogger.ts`, a subscriber that writes safe structured progress lines, so the event bus has a real consumer before SSE exists.

### 4.8 HTTP contract

| Endpoint | Behavior |
| --- | --- |
| `POST /api/benchmarks` | `202 Accepted` after the benchmark and its pending result are committed. |
| `GET /api/benchmarks/:id` | Complete persisted snapshot with common settings and the result. |

Request:

| Field | Rules |
| --- | --- |
| `prompt` | Trimmed non-empty; at most `PROMPT_MAX_CHARS`. |
| `modelIds` | Exactly one unique existing model ID in this slice; the model and provider must be active. |

- The response is the full benchmark snapshot with `pending` results and the `startedAt` instant.
- Missing credentials or prices do not fail the start request; they fail the affected attempt as `configuration` or produce an unavailable cost.
- Unknown or inactive models return `422` with a field error; an unknown benchmark ID returns `404`.
- Provider HTTP statuses are recorded on the result and never become the status of the accepted start request.
- The response contains no credential, environment inventory, base URL of a provider with secrets, or raw provider body.

### 4.9 Frontend

- `/` replaces the temporary status page with the composer: a labelled multiline prompt and a single-model picker grouped by provider. Only active models of active providers appear.
- Submit is disabled while invalid or in flight. On `202` the page shows the benchmark ID, the prompt, the model label and a pending/streaming/terminal status.
- Because SSE is not part of this slice, the result panel exposes an explicit **Refresh** action that fetches `GET /api/benchmarks/:id`. No background polling is introduced.

**Implementation status.** The composer built with v0 currently polls `GET /api/benchmarks/:id` once per second until the run reaches a terminal state. This deviates from the rule above and is pending removal: the result panel keeps only the manual **Refresh** action, and the interval is deleted.
- The terminal panel shows response text or partial text, status, safe error category and message, TTFT, total time, generation tokens/s, input/output tokens, estimated cost with its state/reason and provider-reported cost labelled with its unit.
- `0` and unavailable are rendered differently; unknown values are never shown as `0`.
- The panel never renders a credential, environment value, authorization header or raw provider body.
- Loading, empty, validation, server-error and disconnected states follow [frontend.md](../frontend.md) §7; the layout uses semantic landmarks, keyboard-operable controls, non-color-only statuses and reduced-motion-safe rendering.
- Navigation links only to pages that exist in this slice; `/history` and `/analytics` appear in later slices.

## 5. Invariants

- One benchmark has exactly one result per selected model; this slice always has one.
- Every attempt uses the same stored prompt and common-settings snapshot.
- `t0` is taken at actual dispatch, never at request acceptance or while queued.
- Time to first token comes from the first non-empty visible text delta.
- No automatic retry, hidden repetition or fallback provider call occurs.
- A provider failure, timeout or malformed stream never cancels another attempt and never makes the start request reject.
- Catalog, price and settings snapshots are fixed before dispatch and never rewritten.
- Unknown metrics and costs remain `null`/`unavailable`; zero is used only when genuinely reported or calculated from genuine zero usage.
- Estimated cost is the comparison value; provider-reported cost is auxiliary, keeps its unit and is never substituted or aggregated.
- Credentials are read server-side at dispatch and never stored, returned, logged or included in events or fixtures.
- Each persisted result/benchmark change increments its revision; terminal writes are idempotent.
- Events are published only after the commit and are never the authority for persisted state.

## 6. Required test scenarios

**Domain and metrics** (`tests/contexts/arena/benchmarking/domain/*.test.ts`):

- TTFT is not set by role-only, empty, comment, keepalive or usage-only chunks.
- The first non-empty delta sets TTFT exactly once.
- Total time ends at the terminal state after final usage.
- Throughput formula, missing output tokens, zero and negative generation intervals.
- Wall-clock changes do not affect monotonic durations.
- Partial text and TTFT survive a timeout.
- Every allowed and forbidden lifecycle transition.
- One-model aggregate mapping: success, failure, timeout.

**Pricing** (`tests/contexts/arena/pricing/domain/CostCalculator.test.ts`):

- Exact input-plus-output formula with high-precision rates; genuine zero usage; zero rates.
- `missing_price`, `missing_usage` and `no_usage` states.
- Decimal strings never pass through `Number`; unrounded persistence.
- Provider-reported cost keeps `usd`/`credits`, never replaces the estimate and stays out of totals.

**Provider contract** (`tests/contexts/arena/benchmarking/infrastructure/gateway/openai/*.test.ts`):

- Exact URL, headers, model, prompt and body; session header only when enabled.
- SSE events and multi-byte UTF-8 characters split across arbitrary chunk boundaries.
- Role-only deltas, comments, keepalives, final usage, `[DONE]`.
- Usage present, absent and malformed; provider cost in USD and credits.
- Stream ends without a terminal marker.
- `401`, `403`, `429`, `5xx`, DNS/reset and timeout classification.
- Abort does not leak headers, raw bodies or secrets.

**Application** (`tests/contexts/arena/benchmarking/application/**/*.test.ts`):

- `BenchmarkStarter` rejects an unknown, inactive or duplicate model and a prompt over the bound.
- It resolves the price at `startedAt`, snapshots it and creates the aggregate once.
- Credential resolution failure classifies as `configuration` without calling the gateway.
- Terminal completion is idempotent and publishes exactly one completion event after commit.
- A gateway failure produces a failed result while the benchmark promise resolves.

**Persistence** (`tests/contexts/arena/benchmarking/infrastructure/persistence/sqlite/*.integration.test.ts`):

- Migrations `0004` and `0005` apply after `0003` and record all five.
- Benchmark plus pending result are created atomically; a forced failure leaves no partial row.
- Result and benchmark revisions increase monotonically.
- A duplicate terminal write does not change status or revisions.
- Snapshots survive catalog and price edits unchanged.
- A result started without a price stays cost-unavailable after a price is added.
- Rows survive close/reopen and WAL recovery.

**HTTP** (`tests/http/benchmarks.e2e.test.ts`):

- `POST /api/benchmarks` with one active model returns `202` and the persisted pending snapshot.
- Two model IDs, an unknown model and an overlong prompt return `422` with field errors.
- Missing credentials return `202`, and the attempt later fails with `configuration`.
- `GET /api/benchmarks/:id` returns the persisted result; an unknown ID returns `404`.
- Responses never contain environment values, authorization headers or raw provider bodies.

**UI** (extracted logic `.test.ts` plus manual checks):

- Submit is disabled for an empty prompt or no model and prevents duplicate submission.
- The picker lists only active models of active providers.
- Refresh renders pending, succeeded and failed states; the failed state shows a category.
- `0` and unavailable are visibly different; provider cost shows its unit.
- Keyboard navigation, labels and non-color-only statuses hold.

## 7. Definition of done

- The operator launches one prompt against one model from `/` against a real SQLite file.
- A scripted or real provider stream persists text, TTFT, total time, throughput, usage, estimated cost and optional provider cost.
- A 401, timeout, malformed stream or missing credential is persisted and displayed as a categorized failure without cancelling the process.
- Refresh shows the persisted result after a reload; the benchmark ID remains valid.
- Catalog and price edits after the run do not change the stored snapshots.
- Typecheck, unit, provider-contract, integration and end-to-end suites pass with reported output.
- No automated test calls a real provider or requires a credential.

## 8. Risks and open decisions

- Recovery of a crash during this slice is not implemented until slice 004; a non-terminal row can remain until then. A development reset is required, not a silent repair.
- `modelIds` is capped at one here; slice 004 lifts the cap and adds concurrency. Confirm no external client depends on the temporary shape.
- The common-settings snapshot deliberately omits `max_tokens` and `temperature`; adding a provider-accepted output limit requires a criteria update and an identical value for every attempt.
- The manual refresh is a deliberate temporary UX. TanStack Query or an equivalent client data layer is a possible later choice for polling/caching, but it is a new dependency and not a Phase 0 decision.
- The real provider smoke test is blocked without exported keys and explicit authorization; only scripted streams run in the suite.
- Checkpoint frequency for partial text is an implementation decision; it must keep the terminal write atomic and must not write inside the stream chunk loop.
- `REQUEST_TIMEOUT_MS` is stored in the common settings for reproducibility; confirm whether execution-only settings belong there.
