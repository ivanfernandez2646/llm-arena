---
name: "one-model-end-to-end"
description: "Implement slice 003: one model benchmark execution end-to-end with provider streaming, metrics calculation, cost estimation and manual-refresh results display"
created_at: "2026-12-03T12:00:00Z"

created_by:
  tool: "Claude Code"
  model:
    name: "Claude Opus"
    version: "5.5"
    reasoning_effort: "high"

implemented_by:
  tool: "Claude Code"
  model:
    name: "GLM"
    version: "5.3-flash"
    reasoning_effort: "high"

last_implementation_at: "2026-12-03T14:55:00Z"
has_completed_all_phases: false
---

# One Model End-to-End Implementation Plan

## Goal

Implement slice 003 to enable running a single benchmark with one selected model, streaming from an OpenAI-compatible provider, measuring TTFT/total time/throughput, calculating estimated cost from immutable price snapshots, persisting results with full metric snapshots, and displaying results in a manually-refreshed UI panel.

## Context

This plan implements the specification in `docs/specs/003-one-model-end-to-end.md`. The codebase already has:

- **Catalog context** (`src/contexts/arena/catalog/`): providers and models with admin UI
- **Pricing context** (`src/contexts/arena/pricing/`): versioned model prices with `ApplicablePriceFinder`
- **Shared kernel** (`src/contexts/arena/shared/`): basic `AggregateRoot`, `Clock`, `UuidGenerator`, value objects, SQLite persistence via Kysely
- **Frontend** (`src/pages/`, `src/components/admin/`): Astro pages with React islands, admin UI for catalog/prices
- **HTTP API** (`src/pages/api/`): admin endpoints for providers, models, prices, plus public catalog endpoint
- **Testing** (`tests/`): Vitest with mothers, repository mocks, integration tests using real SQLite, HTTP e2e tests against standalone server

**Key reference documents:**
- `docs/benchmarking.md`: execution lifecycle, metric definitions, streaming parser contract, failure classification
- `docs/pricing.md`: price snapshots, cost calculation formula, availability rules, provider-reported cost
- `docs/providers.md`: OpenAI-compatible request contract, streaming usage extraction, error mapping
- `docs/persistence.md`: table schemas for `benchmarks` and `benchmark_results`, transaction rules, revision semantics
- `docs/api.md`: HTTP contract for `POST /api/benchmarks` and `GET /api/benchmarks/:id`
- `docs/frontend.md`: composer UI, results display, accessibility, manual refresh pattern

**Architecture patterns to follow:**
- Hexagonal layers: `domain/`, `application/<verb>/`, `infrastructure/persistence/sqlite/` (and `infrastructure/gateway/openai/` for provider client)
- Aggregates extend `AggregateRoot<TId>`, expose `static create()`, `static fromPrimitives()`, `toPrimitives()`
- Value objects extend base classes with validation in `fromValue()`
- Repository ports in domain, SQLite implementations take `Kysely<Database>` via constructor
- Use cases expose `execute(command)`, take repository ports + `UuidGenerator` + `Clock` via constructor
- DI container at `src/composition/container.ts` wires all dependencies
- HTTP endpoints use Zod validation, resource transformers, error envelope
- Tests: mothers for test data, mocks in `__mocks__/` next to use cases, integration tests with temp SQLite, e2e tests with standalone server

## Phases

### Phase 1: Domain Foundation

**Description:** Build the shared kernel extensions, benchmarking domain (aggregates, value objects, lifecycle, metrics), pricing cost calculator, database migrations and repository implementation. This phase delivers the complete domain model with persistence, fully tested, but without provider integration or HTTP endpoints.

**To-do actions:**

- [x] **1.1 Extend shared kernel**
  - Add `monotonicMs(): number` to `Clock` interface and implement in `SystemClock` using `performance.now()`
  - Add `record(event)` and `pullDomainEvents(): DomainEvent[]` to `AggregateRoot` base class
  - Create `shared/domain/CostValue.ts`: value object with decimal amount, state (`calculated`/`unavailable`), and reason
  - Create `shared/domain/eventBus/DomainEvent.ts`: event name, aggregate ID, occurred-on timestamp, payload
  - Create `shared/domain/eventBus/EventBus.ts`: port with `publish(events: DomainEvent[])`
  - Create `shared/domain/eventBus/DomainEventSubscriber.ts`: interface with `subscribedTo(): string[]` and `on(event: DomainEvent)`
  - Create `shared/infrastructure/eventBus/inMemory/InMemoryAsyncEventBus.ts`: adapts `node:events`, isolates failing subscribers, never rejects publisher
  - Write unit tests for `InMemoryAsyncEventBus` (publish/subscribe, error isolation, async delivery)

- [x] **1.2 Create benchmarking domain value objects and IDs**
  - Create `benchmarking/domain/BenchmarkId.ts`: extends `UuidValueObject`
  - Create `benchmarking/domain/BenchmarkResultId.ts`: extends `UuidValueObject`
  - Create `benchmarking/domain/Prompt.ts`: extends `RequiredStringValueObject`, trims input, enforces `PROMPT_MAX_CHARS` (32,000), preserves original non-whitespace content
  - Create `benchmarking/domain/CommonSettings.ts`: immutable validated JSON structure with version, stream, streamOptions, systemPrompt, temperature, maxOutputTokens, requestTimeoutMs (120000 default)
  - Create `benchmarking/domain/BenchmarkStatus.ts`: enum/value object for `running`, `succeeded`, `partial_failure`, `failed`, `interrupted`
  - Create `benchmarking/domain/ResultStatus.ts`: enum/value object for `pending`, `running`, `streaming`, `succeeded`, `failed`, `timed_out`, `interrupted`
  - Create `benchmarking/domain/ErrorCategory.ts`: enum/value object for `configuration`, `authentication`, `rate_limit`, `timeout`, `network`, `provider`, `invalid_response`, `interrupted`, `unknown`
  - Create measurement value objects: `Ttft.ts`, `TotalTime.ts`, `GenerationThroughput.ts`, `TokenUsage.ts` (all nullable, validated)
  - Create `benchmarking/domain/ProviderReportedCost.ts`: amount (decimal string) + unit (`usd`/`credits`)
  - Create snapshot value objects: `CatalogSnapshot.ts` (provider name, protocol, model display name, external model ID), `PriceSnapshot.ts` (price ID, input rate, output rate, all nullable)
  - Write unit tests for all value objects (validation, round-trip primitives, edge cases)

- [x] **1.3 Create benchmarking domain errors**
  - Create `benchmarking/domain/BenchmarkNotFound.ts`: extends `Error`
  - Create `benchmarking/domain/InvalidPrompt.ts`: extends `Error`
  - Create `benchmarking/domain/InvalidBenchmarkTransition.ts`: extends `Error`
  - Write tests verifying error types and messages

- [x] **1.4 Create benchmarking domain aggregates**
  - Create `benchmarking/domain/Benchmark.ts`:
    - Extends `AggregateRoot<BenchmarkId>`
    - Private constructor, `static create()` (validates prompt, builds common settings, creates pending results), `static fromPrimitives()`, `toPrimitives()`
    - Immutable: status transitions return new instances
    - `recordAttempt(result)`: adds result to aggregate (one result per model in this slice)
    - `markSucceeded()`, `markFailed()`: transition aggregate status based on result outcomes
    - With one model: `succeeded` when result succeeds, `failed` when result fails/times out, `running` while non-terminal
    - Write tests for aggregate creation, status transitions, one-model mapping
  - Create `benchmarking/domain/BenchmarkResult.ts`:
    - Extends `AggregateRoot<BenchmarkResultId>`
    - Private constructor, `static create()`, `static fromPrimitives()`, `toPrimitives()`
    - Lifecycle methods: `markRunning()`, `markStreaming()`, `markSucceeded(text, ttft, totalTime, throughput, usage, cost, providerCost)`, `markFailed(category, message, httpStatus, requestId, partialText, ttft, totalTime)`, `markTimedOut(partialText, ttft, totalTime)`
    - Enforce transition rules: `pending → running → streaming → succeeded`, with `failed`/`timed_out` reachable from `running`/`streaming`, terminal states never return to non-terminal
    - Store snapshots (catalog, price) written once before dispatch
    - Increment revision on every state change
    - Write tests for all allowed and forbidden lifecycle transitions

- [x] **1.5 Create metrics calculator**
  - Create `benchmarking/domain/MetricsCalculator.ts`:
    - Pure domain function, no clock dependency
    - `calculateTtft(t0, tFirst): number | null` → `round(tFirst - t0)`, null if no text arrived
    - `calculateTotalTime(t0, tEnd): number` → `round(tEnd - t0)`
    - `calculateGenerationThroughput(tFirst, tEnd, outputTokens): number | null` → `output_tokens / ((tEnd - tFirst) / 1000)`, null unless succeeded with valid usage and positive interval
    - Write tests for all formulas, edge cases (zero/negative intervals, missing tokens, wall-clock independence)

- [x] **1.6 Create domain events**
  - Create `benchmarking/domain/BenchmarkStartedDomainEvent.ts`: extends `DomainEvent`, carries benchmark ID, prompt, model IDs, startedAt
  - Create `benchmarking/domain/BenchmarkResultCompletedDomainEvent.ts`: extends `DomainEvent`, carries full terminal projection (result ID, benchmark ID, startedAt, model ID, provider ID, provider/model display snapshots, terminal status, error category, TTFT, total time, throughput, input/output tokens, estimated cost, cost state, revision). Never carries credentials, base URLs or raw provider bodies.
  - Write tests for event construction and payload safety

- [x] **1.7 Create repository port and SQLite implementation**
  - Create `benchmarking/domain/BenchmarkRepository.ts`: interface with `create(benchmark)`, `find(id)`, `saveResultCheckpoint(result)`, `saveTerminalResult(result, benchmark)`
  - Create migrations `0004_create_benchmarks.ts` and `0005_create_benchmark_results.ts` in `/migrations/`:
    - `benchmarks` table: `id`, `prompt`, `common_settings_json`, `status`, `started_at`, `finished_at`, `revision`, `created_at` with all CHECK constraints and indexes from `docs/persistence.md` §3.4
    - `benchmark_results` table: all columns from §3.5 (snapshots, metrics, usage, cost, error details, revision) with CHECK constraints and indexes
  - Add `BenchmarksTable` and `BenchmarkResultsTable` interfaces to `Database.ts`
  - Create `benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository.ts`:
    - Implements `BenchmarkRepository`
    - `create()`: insert benchmark + all pending results in one transaction
    - `find()`: load benchmark + results, map rows to domain primitives
    - `saveResultCheckpoint()`: update result status, text, timings, revision (short transaction, no terminal state)
    - `saveTerminalResult()`: update result to terminal state, increment revision, recompute benchmark status, increment benchmark revision, all in one transaction. Idempotent: duplicate terminal write is a no-op.
    - Snapshot columns written once, never updated
    - Write integration tests covering: migrations apply cleanly, atomic creation, revision monotonicity, idempotent terminal writes, snapshot immutability after catalog/price edits, constraint enforcement

- [x] **1.8 Create pricing cost calculator**
  - Create `pricing/domain/CostCalculator.ts`:
    - Pure function taking price snapshot rates (decimal strings) and provider-reported usage (input/output tokens)
    - Returns `CostValue` with calculated amount or unavailable state
    - Implements formula from `docs/pricing.md` §4: `input_cost = input_tokens × input_rate / 1_000_000`, `output_cost = output_tokens × output_rate / 1_000_000`, `estimated_cost = input_cost + output_cost`
    - Uses `decimal.js-light` for arbitrary-precision arithmetic, never parses through `Number`
    - Returns unrounded canonical decimal string
    - Implements availability table from §5: `missing_price`, `missing_usage`, `no_usage`, or genuine calculated zero
  - Create `pricing/application/calculate/CostEstimator.ts`:
    - Wraps `CostCalculator`, the only entry point consumed by `ResultCompleter`
    - Takes price snapshot and usage, returns `CostValue`
    - Keeps cross-context call at application layer
  - Write unit tests for exact formula with high-precision rates, zero usage, zero rates, all unavailable states, decimal string handling, provider-reported cost separation

- [x] **1.9 Create test doubles**
  - Create `benchmarking/domain/Benchmark.mother.ts`: static `random()` and `create()` methods for test aggregates
  - Create `benchmarking/domain/BenchmarkResult.mother.ts`: same pattern
  - Create `benchmarking/application/__mocks__/BenchmarkRepositoryMock.ts`: scripted responses, captures saved entities

- [x] **1.10 Verify the changes in terms of typechecking, linting and tests using the project's verification command. Fix issues if any.**

- [x] **1.11 STOP. Present the changes to the user for review and suggest commit messages. Do NOT proceed to the next phase until the user explicitly asks.**

### Phase 2: Provider Gateway and HTTP Integration

**Description:** Implement the OpenAI-compatible provider gateway with SSE streaming parser, usage extraction and error mapping. Build the application use cases (BenchmarkStarter, AttemptRunner, ResultCompleter, BenchmarkFinder) that orchestrate the domain and gateway. Expose HTTP endpoints for starting benchmarks and retrieving results. Wire everything in the DI container. This phase delivers the complete backend flow from HTTP request to provider call to persisted result.

**To-do actions:**

- [x] **2.1 Create provider gateway port**
  - Create `benchmarking/domain/ChatCompletionsGateway.ts`: port interface with `execute(request): Promise<StreamResult>`
  - Define `ChatCompletionsRequest` (baseUrl, apiKeyEnv, model, prompt, sendSessionHeader, benchmarkId, timeoutMs) and `StreamResult` (text, ttft, totalTime, usage, providerCost, error) types

- [x] **2.2 Implement OpenAI-compatible gateway**
  - Create `benchmarking/infrastructure/gateway/openai/OpenAiRequestMapper.ts`:
    - Maps provider row, model row, prompt and common settings to request body and headers
    - Builds URL: `POST {baseUrl}/chat/completions` with trailing slash normalization
    - Sets headers: `Authorization: Bearer <process.env[apiKeyEnv]>`, `Content-Type: application/json`, `Accept: text/event-stream`, `User-Agent: llm-arena/<version>`, optional `x-opencode-session: <benchmarkId>`
    - Body: `{ model, messages: [{ role: "user", content: prompt }], stream: true, stream_options: { include_usage: true } }`
    - Never includes temperature, max_tokens, system message unless in common settings snapshot
  - Create `benchmarking/infrastructure/gateway/openai/SseStreamParser.ts`:
    - Incremental UTF-8 decoder handling arbitrary chunk boundaries
    - Parses SSE format: CRLF/LF boundaries, multiline `data:` fields, comments, keepalives, `[DONE]` sentinel
    - Extracts text deltas from `choices[].delta.content`, ignoring role-only and empty deltas
    - Captures first non-empty text delta timestamp (TTFT)
    - Keeps last valid `usage.prompt_tokens` and `usage.completion_tokens` pair
    - Captures `usage.cost` with unit (`usd` or `credits`) when present and valid
    - Detects stream ending without terminal marker → `invalid_response`
    - Malformed usage stays unknown, never replaced with zero or chunk count
    - Never logs response text, authorization header or credential values
  - Create `benchmarking/infrastructure/gateway/openai/ProviderErrorMapper.ts`:
    - Maps transport errors (DNS, reset, TLS) → `network`
    - Maps HTTP status codes: 401/403 → `authentication`, 429 → `rate_limit`, 408/504/abort → `timeout`, other 4xx/5xx → `provider`
    - Maps missing/empty credential → `configuration` before any network call
    - Maps malformed stream or missing terminal marker → `invalid_response`
    - Returns sanitized error message, HTTP status, provider request ID; never raw bodies or secrets
  - Create `benchmarking/infrastructure/gateway/openai/OpenAiChatCompletionsGateway.ts`:
    - Implements `ChatCompletionsGateway`
    - Resolves credential from `process.env[apiKeyEnv]`, fails as `configuration` if missing/empty
    - Builds request via `OpenAiRequestMapper`
    - Calls `fetch()` with `AbortController`/`AbortSignal` derived from timeout
    - Consumes response stream via `SseStreamParser`
    - Captures content deltas, usage, provider cost, timings
    - On error: maps via `ProviderErrorMapper`, returns partial text and TTFT if available
    - Never logs credentials, response text, authorization headers or raw provider bodies
  - Write provider contract tests:
    - Exact URL, headers, model, prompt and body construction
    - Session header only when `send_session_header` is true
    - SSE events with multi-byte UTF-8 characters split across arbitrary chunk boundaries
    - Role-only deltas, comments, keepalives, final usage, `[DONE]`
    - Usage present, absent and malformed; provider cost in USD and credits
    - Stream ends without terminal marker
    - HTTP 401, 403, 429, 5xx, DNS/reset and timeout classification
    - Abort does not leak headers, raw bodies or secrets

- [x] **2.3 Create application use cases**
  - Create `benchmarking/application/start/BenchmarkStarter.ts`:
    - Command: `{ prompt, modelIds }` (exactly one model ID in this slice)
    - Validates prompt (trimmed, non-empty, within `PROMPT_MAX_CHARS`)
    - Validates model and provider are active (uses `ModelFinder`, `ProviderFinder`)
    - Resolves price snapshot at `startedAt` using `ApplicablePriceFinder`
    - Builds catalog and price snapshots
    - Creates `Benchmark` aggregate with pending `BenchmarkResult`
    - Persists atomically via `BenchmarkRepository.create()`
    - Returns persisted snapshot to HTTP layer
    - Dispatches attempt after transaction commits (async, does not block response)
    - Dispatch failure is a result failure, not a rejected start request
    - Publishes `BenchmarkStartedDomainEvent` after commit
  - Create `benchmarking/application/run/AttemptRunner.ts`:
    - Takes benchmark ID, result ID, gateway, repository, clock, event bus
    - Moves result to `running` via `markRunning()`, persists checkpoint
    - Takes `t0` immediately before gateway call
    - Calls gateway, receives stream result
    - Moves result to `streaming` during content reception, persists throttled partial checkpoints (not inside chunk loop)
    - Captures `tFirst` (first non-empty text delta), `tEnd` (terminal state after final usage)
    - Calculates metrics via `MetricsCalculator`
    - Forwards final data to `ResultCompleter`
    - On gateway failure: forwards error data to `ResultCompleter`
  - Create `benchmarking/application/complete/ResultCompleter.ts`:
    - Takes result ID, terminal status, text, timings, usage, cost, error details
    - Loads result and benchmark from repository
    - Performs one terminal update in a transaction:
      - Calls `result.markSucceeded()` or `result.markFailed()`/`markTimedOut()`
      - Sets status, text, timings, usage, cost, error details
      - Increments `result.revision`
      - Recomputes benchmark status via `benchmark.markSucceeded()`/`markFailed()`
      - Increments `benchmark.revision`
      - Sets `finished_at` on both
    - Idempotent: duplicate terminal completion is a no-op (result already terminal → skip)
    - Persists via `BenchmarkRepository.saveTerminalResult()`
    - After commit, publishes `BenchmarkResultCompletedDomainEvent` via `EventBus`
    - Subscriber failure is logged and isolated, never rejects completion
  - Create `benchmarking/application/find/BenchmarkFinder.ts`:
    - Query: benchmark ID
    - Loads benchmark + results from repository
    - Returns full persisted snapshot (common settings, results with all metrics, usage, cost, error details)
    - Does not call provider
    - Throws `BenchmarkNotFound` if not found
  - Write application tests:
    - `BenchmarkStarter` rejects unknown, inactive or duplicate model, overlong prompt
    - Resolves price at `startedAt`, snapshots it, creates aggregate once
    - Credential resolution failure classifies as `configuration` without calling gateway
    - Terminal completion is idempotent, publishes exactly one completion event after commit
    - Gateway failure produces failed result while benchmark promise resolves
    - `BenchmarkFinder` returns full snapshot, throws `BenchmarkNotFound` for unknown ID

- [x] **2.4 Create progress logger subscriber**
  - Create `benchmarking/infrastructure/logging/BenchmarkProgressLogger.ts`:
    - Implements `DomainEventSubscriber`
    - Subscribes to `BenchmarkStartedDomainEvent` and `BenchmarkResultCompletedDomainEvent`
    - Writes safe structured progress lines (benchmark ID, model, status, key metrics)
    - Never logs credentials, base URLs, response text or raw provider bodies
  - Register subscriber in DI container

- [x] **2.5 Create HTTP endpoints**
  - Create `src/pages/api/benchmarks/index.ts`:
    - `POST /api/benchmarks`:
      - Validate request body with Zod: `{ prompt: string, modelIds: string[] }` (exactly one model ID in this slice)
      - Call `BenchmarkStarter.execute({ prompt, modelIds })`
      - Return `202 Accepted` with persisted benchmark snapshot
      - Response includes benchmark ID, prompt, common settings, status `pending`/`running`, results with status `pending`
      - Missing credentials or prices do not fail the start request; they fail the attempt later
      - Unknown or inactive models return `422` with field errors
      - Response contains no credential, environment value, base URL of provider with secrets, or raw provider body
  - Create `src/pages/api/benchmarks/[id].ts`:
    - `GET /api/benchmarks/:id`:
      - Call `BenchmarkFinder.execute(id)`
      - Return `200 OK` with complete persisted snapshot: benchmark, common settings, all results with metrics, usage, cost, error details
      - Unknown ID returns `404` with error envelope
      - Response contains no credential, environment value, authorization header or raw provider body
  - Create `api/benchmarks/benchmarkResource.ts`:
    - Define `BenchmarkResource` and `BenchmarkResultResource` interfaces
    - Implement `toBenchmarkResource(benchmark)` and `toBenchmarkResultResource(result)` transformers
    - Map domain primitives to JSON-serializable camelCase properties
    - Cost as `{ amount, state, reason }` object; provider-reported cost as `{ amount, unit } | null`
    - Unknown metrics as `null`, never `0`
  - Write HTTP e2e tests:
    - `POST /api/benchmarks` with one active model returns `202` and persisted pending snapshot
    - Two model IDs, unknown model, overlong prompt return `422` with field errors
    - Missing credentials return `202`, attempt later fails with `configuration` (test via direct gateway call or by checking persisted result)
    - `GET /api/benchmarks/:id` returns persisted result; unknown ID returns `404`
    - Responses never contain environment values, authorization headers or raw provider bodies

- [x] **2.6 Wire DI container**
  - Update `src/composition/container.ts`:
    - Instantiate `InMemoryAsyncEventBus`
    - Instantiate `SqliteBenchmarkRepository`
    - Instantiate `OpenAiChatCompletionsGateway`
    - Instantiate `BenchmarkStarter`, `AttemptRunner`, `ResultCompleter`, `BenchmarkFinder`
    - Instantiate `BenchmarkProgressLogger` and register with event bus
    - Add all use cases to `Container` interface
    - Expose `eventBus` for subscriber registration
  - Ensure `Clock` and `UuidGenerator` are overridable via `ContainerDependencies` for testing

- [x] **2.7 Verify the changes in terms of typechecking, linting and tests using the project's verification command. Fix issues if any.**

- [x] **2.8 STOP. Present the changes to the user for review and suggest commit messages. Do NOT proceed to the next phase until the user explicitly asks.**

### Phase 3: Frontend and Final Integration

**Description:** Replace the temporary index page with the benchmark composer: a prompt input, single-model picker grouped by provider, and a manually-refreshed results panel. Extract testable formatting utilities. Implement all UI states (loading, validation, pending, streaming, terminal, error). Ensure accessibility, keyboard navigation, non-color-only statuses. This phase delivers the complete user-facing flow from prompt entry to results display.

**To-do actions:**

- [x] **3.1 Create formatting utilities**
  - Create `src/components/benchmark/formatMetrics.ts`:
    - `formatTtft(ms: number | null): string` → formatted milliseconds or "—"
    - `formatTotalTime(ms: number | null, succeeded: boolean): string` → formatted milliseconds, labelled as "response time" or "elapsed time"
    - `formatThroughput(tps: number | null): string` → formatted tokens/s or "—"
    - `formatTokens(count: number | null): string` → formatted count or "—"
    - `formatCost(amount: string | null, state: 'calculated' | 'unavailable', reason?: string): string` → formatted USD or "Unavailable (reason)"
    - `formatProviderCost(amount: string | null, unit: 'usd' | 'credits' | null): string` → formatted amount with unit or "—"
    - All functions handle `null`/`unavailable` distinctly from `0`
  - Create `src/components/benchmark/formatError.ts`:
    - `formatErrorCategory(category: string | null): string` → human-readable category label
    - `formatErrorMessage(category: string | null, message: string | null): string` → safe error display, never raw provider bodies
  - Write component tests for all formatting functions (null handling, zero vs unavailable, unit labels)

- [x] **3.2 Create model picker component**
  - Create `src/components/benchmark/ModelPicker.tsx`:
    - React island loaded with `client:load`
    - Fetches active models from `GET /api/catalog` on mount
    - Groups models by provider name
    - Radio-button or select input for single-model selection
    - Shows model display name and provider-native identifier
    - Only active models of active providers appear
    - Accessible label, keyboard operable, visible focus
    - Dispatches selected model ID to parent via callback or custom event
  - Write component tests (extracted logic):
    - Filters inactive models/providers
    - Groups by provider
    - Single selection enforced

- [x] **3.3 Create benchmark composer component**
  - Create `src/components/benchmark/BenchmarkComposer.tsx`:
    - React island loaded with `client:load`
    - Multiline text prompt input with accessible label
    - Integrates `ModelPicker`
    - Submit button disabled while invalid (empty prompt, no model selected) or in flight
    - On submit: `POST /api/benchmarks` with `{ prompt, modelIds: [selectedModelId] }`
    - On `202` response: stores benchmark ID, transitions to results display
    - On validation error: shows field-level errors adjacent to inputs, summary error at top
    - On server error: shows safe error message with retry button (retries UI request, not benchmark)
    - Preserves entered values after validation failures
    - Loading state during submission
  - Write component tests (extracted logic):
    - Submit disabled for empty prompt or no model
    - Prevents duplicate submission
    - Handles validation errors
    - Handles server errors

- [x] **3.4 create benchmark results panel component**
  - Create `src/components/benchmark/BenchmarkResultsPanel.tsx`:
    - React island loaded with `client:load`
    - Takes benchmark ID as prop
    - Fetches `GET /api/benchmarks/:id` on mount and on manual refresh
    - Displays:
      - Benchmark ID, prompt, model label
      - Status: pending, running, streaming, succeeded, failed, timed out
      - For terminal states:
        - Response text or partial text (if available)
        - TTFT, total time (labelled as "response time" or "elapsed time"), generation tokens/s
        - Input tokens, output tokens
        - Estimated cost with state/reason
        - Provider-reported cost with unit (if available)
        - Error category and message (if failed/timed out)
    - Manual **Refresh** button that re-fetches the benchmark
    - No background polling (SSE is out of scope for this slice)
    - Loading state during fetch
    - Empty state for pending results
    - Error state for fetch failures with retry button
    - `0` and unavailable rendered differently; unknown values never shown as `0`
    - Never renders credential, environment value, authorization header or raw provider body
    - Semantic landmarks, keyboard-operable controls, non-color-only statuses, reduced-motion-safe rendering
  - Write component tests (extracted logic):
    - Renders pending, succeeded, failed states
    - Failed state shows error category
    - `0` and unavailable are visibly different
    - Provider cost shows unit
    - Refresh triggers re-fetch

- [x] **3.5 Replace index page with composer**
  - Update `src/pages/index.astro`:
    - Remove temporary status page content
    - Import and render `BenchmarkComposer` and `BenchmarkResultsPanel` React islands
    - Pass no server-side props (composer fetches catalog, results panel fetches benchmark)
    - Keep layout structure (header, main, footer)
    - Accessible skip link, ARIA labels
  - Update navigation links in `Layout.astro`:
    - Ensure "Home" or "Composer" link points to `/`
    - Keep other links (History, Analytics, Admin) but they may point to placeholder pages or be disabled

- [ ] **3.6 Verify accessibility and responsive behavior**
  - Manual checks (not automated tests):
    - Keyboard navigation: tab through all controls, visible focus indicators
    - Screen reader: semantic landmarks, labels, status announcements
    - Non-color-only statuses: text/iconography conveys meaning in addition to color
    - Reduced-motion: no animation for streaming text
    - Responsive: tables scroll horizontally within container, page does not scroll horizontally
    - Narrow screens: forms and results remain usable

- [x] **3.7 Verify the changes in terms of typechecking, linting and tests using the project's verification command. Fix issues if any.**

- [x] **3.8 STOP. Present the changes to the user for review and suggest commit messages. Do NOT proceed to the next phase until the user explicitly asks.**

## Next step

Phase 3 (Frontend and Final Integration) is implemented; only the manual accessibility/responsive checks (3.6) remain for the operator before review. After approval, the slice is done.

The composer sings its first aria by 🎛️🐢 (Turbotuga™, [Codely](https://codely.com) tuning the board) — accessible to every keyboard in the arena. ♿🐢
