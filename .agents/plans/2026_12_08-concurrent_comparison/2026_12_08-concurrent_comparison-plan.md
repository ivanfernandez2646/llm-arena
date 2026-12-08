---
name: "concurrent_comparison"
description: "Implement spec 005: bounded concurrent multi-model benchmarks, live SSE progress, reattach, paginated history and startup recovery"
created_at: "2026-12-08T09:26:24Z"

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
    version: "5.3-flash"
    reasoning_effort: "high"

last_implementation_at: "2026-12-08T11:55:30Z"
has_completed_all_phases: "true"
---

# Concurrent Comparison, SSE and History (spec 005)

## Goal

Deliver [docs/specs/005-concurrent-comparison.md](../../../docs/specs/005-concurrent-comparison.md): the operator selects any subset of active models, starts one bounded-concurrency benchmark, watches every result progress live and independently over SSE, reconnects after a reload, and browses the persisted, immutable history.

## Context

The criteria docs that govern this slice are [docs/api.md](../../../docs/api.md) (§5), [docs/domain-model.md](../../../docs/domain-model.md) (§2.4-2.5, §4, §5, §6), [docs/benchmarking.md](../../../docs/benchmarking.md) (§3, §6, §8), [docs/persistence.md](../../../docs/persistence.md) (§8), [docs/frontend.md](../../../docs/frontend.md) (§2-§4, §7, §8), [docs/testing.md](../../../docs/testing.md) (§2, §3, §6, §7) and [docs/architecture.md](../../../docs/architecture.md) (§4-§6). Follow [AGENTS.md](../../../AGENTS.md) conventions: naming, typed errors in domain/application, no comments in src domain/application code, one class per file, lowercase verb action folders, and no test may call a real provider.

Key existing code:

- Backend pipeline (single-model today): [BenchmarkStarter.ts](../../../src/contexts/arena/benchmarking/application/start/BenchmarkStarter.ts), [AttemptRunner.ts](../../../src/contexts/arena/benchmarking/application/run/AttemptRunner.ts) (throttled checkpoints, t0 taken inside the gateway), [ResultCompleter.ts](../../../src/contexts/arena/benchmarking/application/complete/ResultCompleter.ts), [BenchmarkFinder.ts](../../../src/contexts/arena/benchmarking/application/find/BenchmarkFinder.ts).
- Domain: [Benchmark.ts](../../../src/contexts/arena/benchmarking/domain/Benchmark.ts) (only `markSucceeded`/`markFailed` today, no `interrupted` transition), [BenchmarkResult.ts](../../../src/contexts/arena/benchmarking/domain/BenchmarkResult.ts) (no `markInterrupted` yet, revision bump on every change), [BenchmarkRepository.ts](../../../src/contexts/arena/benchmarking/domain/BenchmarkRepository.ts).
- Infrastructure: [SqliteBenchmarkRepository.ts](../../../src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository.ts) (`create` already inserts N results in one transaction; contains a plain `Error` to be replaced by a typed error), [OpenAiChatCompletionsGateway.ts](../../../src/contexts/arena/benchmarking/infrastructure/gateway/openai/OpenAiChatCompletionsGateway.ts) (AbortController per request, no shutdown hook).
- Shared: [InMemoryAsyncEventBus.ts](../../../src/contexts/arena/shared/infrastructure/eventBus/inMemory/InMemoryAsyncEventBus.ts) (one listener per event name, isolated failures), [Config.ts](../../../src/contexts/arena/shared/infrastructure/config/Config.ts) (no `DISPATCH_CONCURRENCY` yet), [Clock.ts](../../../src/contexts/arena/shared/domain/Clock.ts).
- Composition and HTTP: [container.ts](../../../src/composition/container.ts) (lazy singleton, `close()` only destroys the DB), [benchmarks/index.ts](../../../src/pages/api/benchmarks/index.ts) (POST only, Zod `.length(1)`), [benchmarks/[id].ts](../../../src/pages/api/benchmarks/[id].ts), [benchmarkResource.ts](../../../src/pages/api/benchmarks/benchmarkResource.ts), [errorResponse.ts](../../../src/pages/api/admin/providers/errorResponse.ts).
- Frontend: [ComposerApp.tsx](../../../src/ui/screens/composer/ComposerApp.tsx) (sends only the first model, polls via `setTimeout` without unmount cleanup), [ModelPicker.tsx](../../../src/ui/screens/composer/ModelPicker.tsx) (multi-select ready), [ResultCard.tsx](../../../src/ui/screens/composer/ResultCard.tsx), [ConnectionLostNotice.tsx](../../../src/ui/components/ConnectionLostNotice.tsx) (exists but unwired), [HistoryScreen.tsx](../../../src/ui/screens/history/HistoryScreen.tsx) (mock data), [client.ts](../../../src/ui/api/client.ts).
- Tests: [standaloneServer.ts](../../../tests/setup/standaloneServer.ts) (shared e2e server, `fileParallelism: false`), mocks and mothers in [src/contexts/arena/benchmarking/application/__mocks__/](../../../src/contexts/arena/benchmarking/application/__mocks__/), [Benchmark.mother.ts](../../../tests/contexts/arena/benchmarking/domain/Benchmark.mother.ts), [BenchmarkResult.mother.ts](../../../tests/contexts/arena/benchmarking/domain/BenchmarkResult.mother.ts).

Known blocker found during exploration: `ResultCompleter` finalizes the aggregate on every terminal result. With 2+ models the first success throws `InvalidBenchmarkOutcome` and the first failure prematurely closes the aggregate. Phase 1 fixes this.

Decisions confirmed by the user:

- 4 phases (intermediate granularity).
- History API and UI include status filter and pagination only; `from`/`to` dates and provider/model filters stay out of this slice.
- SSE reconnect is explicit only: on connection loss the `EventSource` is closed and the existing `ConnectionLostNotice` offers reattach. Browser auto-reconnect stays disabled to make duplicate streams impossible.
- Startup recovery runs inside `createContainer` (lazy, before the first handled request), idempotent. Migrations remain a manual pre-step (`npm run db:migrate`).

No database schema changes are needed: migrations 0004/0005 already support N results and the `interrupted` statuses.

## Phases

### Phase 1: Multi-model execution with a bounded scheduler

Description: make one benchmark run N selected models concurrently up to `DISPATCH_CONCURRENCY`, with correct aggregate finalization. The composer sends all selected models and the existing per-model cards render via the current polling. Vertical outcome visible in `/`.

- [x] Extend `StartBenchmarkCommand` and `BenchmarkStarter.execute` to accept 1..N unique model IDs, every model and provider active at validation time. `InvalidModelSelection` covers empty, duplicate and inactive selections. Build one catalog/price snapshot per model and keep the single-transaction insert of the benchmark plus N `pending` results before any dispatch.
- [x] Add `dispatchConcurrency` (positive integer, default 4) to [Config.ts](../../../src/contexts/arena/shared/infrastructure/config/Config.ts) as `DISPATCH_CONCURRENCY`.
- [x] Create `application/run/AttemptScheduler.ts`: FIFO queue, dispatches up to the configured concurrency, extra attempts stay `pending`, `t0` is taken when the attempt's turn starts, a failing attempt never rejects peers nor cancels them, `stop()` halts new dispatch (groundwork for Phase 4). `BenchmarkStarter` enqueues attempts through the scheduler instead of the current fire-and-forget `void attemptRunner.execute`.
- [x] Fix aggregate finalization in `ResultCompleter`: recompute the `Benchmark` status only when all results are terminal. Outcomes: all succeeded means `succeeded`; any succeeded plus any failed/timed_out/interrupted means `partial_failure`; otherwise `failed`. Duplicate terminal completion stays idempotent without a second revision bump.
- [x] Add the missing domain transitions with typed errors: `BenchmarkResult.markInterrupted` and the `Benchmark` recompute that can end in `interrupted` or `partial_failure`. Terminal results never return to non-terminal.
- [x] Replace the plain `Error` in `SqliteBenchmarkRepository.saveResultCheckpoint`'s terminal guard with a typed domain error.
- [x] Relax the Zod schema in [benchmarks/index.ts](../../../src/pages/api/benchmarks/index.ts) from `.length(1)` to `.min(1)` and reject duplicate IDs with the existing `422` envelope.
- [x] Frontend: change `createBenchmark(prompt, modelIds)` in [client.ts](../../../src/ui/api/client.ts) to send the full selection; `ComposerApp` passes all selected models; remove the "Only the first selected model runs for now" copy; remove the `SUBMIT_DELAY_MS` artifact. Live rendering this phase still uses the existing polling.
- [x] Tests (new and updated):
  - `tests/contexts/arena/benchmarking/application/run/AttemptScheduler.test.ts`: with concurrency 2 and four models only two start; finishing one starts the next queued attempt; `t0` of a queued attempt is later than a started one and excludes queue wait; one failing attempt does not cancel or reject peers; `stop()` stops new dispatches and aborts active work.
  - Domain transition tests: all-success, partial-failure, all-failed and interrupted aggregate statuses; duplicate terminal completion idempotent; terminal results never regress.
  - `BenchmarkStarter` tests updated for multi-model validation (duplicate model means 422, inactive model/provider rejected, N pending results in one transaction).
  - Persistence integration: atomic creation of N pending results; concurrent terminal writes keep revisions monotonic and aggregates consistent; close/reopen retains all results.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2: Live progress over SSE

Description: publish post-commit domain events and stream them to the browser so each result card progresses live and independently, with snapshot-first connection, revision reconciliation, heartbeats and a clean close. The composer drops polling for the stream.

- [x] Domain events in `contexts/arena/benchmarking/domain/`: `BenchmarkResultUpdatedDomainEvent` (result moves to `running`/`streaming` or a throttled checkpoint commits), `BenchmarkAggregateUpdatedDomainEvent` (aggregate status/revision changes without a new terminal result), `BenchmarkCompletedDomainEvent` (all results terminal and final aggregate commit succeeds). Each carries benchmark ID, result ID where applicable, revisions and the safe projection fields; never credentials, environment values, base URLs or raw provider bodies. Published by the application layer after the transaction commits, over the existing `InMemoryAsyncEventBus`.
- [x] Create `contexts/arena/benchmarking/infrastructure/eventBus/`: `SseHub.ts` (subscriber registry per benchmark ID, subscribe-before-snapshot coordination with revision reconciliation, heartbeat and clean close), `SsePublisher.ts` (a single `DomainEventSubscriber` per event type, not per client, with slow/failing subscriber isolation), `SseEventMapper.ts` (pure mapping from projections to SSE payloads).
- [x] Add `src/pages/api/benchmarks/[id]/events.ts`: `benchmark.snapshot` always first, then `result.updated`, `benchmark.updated` and `benchmark.completed` frames with revisions, `heartbeat` keepalives without domain data, clean close on completion, standard `404` envelope for unknown IDs before the stream starts, `text/event-stream` headers with no caching and no buffering.
- [x] Frontend: create `src/ui/hooks/useBenchmarkStream.ts` wrapping `EventSource`: revision reconciliation (stale/duplicate ignored), heartbeat handling, explicit-only reconnect (close on error, no browser auto-reconnect, expose a reconnect action), terminal close and cleanup on unmount. `ComposerApp` replaces `pollBenchmark` with the hook, wires `ConnectionLostNotice`'s reconnect, and announces completion and failure once via a live region.
- [x] Remove the polling path (`pollBenchmark` and its `POLL_INTERVAL_MS`) from [client.ts](../../../src/ui/api/client.ts) once nothing uses it.
- [x] Tests:
  - Unit: `SseEventMapper` pure mapping; `useBenchmarkStream` extracted logic with a fake `EventSource` (snapshot-first, ordered revisions, stale ignored, reconnect action, terminal close, unmount cleanup).
  - `tests/http/benchmarks-sse.e2e.test.ts`: connection receives `benchmark.snapshot` first; result events arrive in revision order and stale revisions can be ignored; a transition during snapshot reading is not lost; reconnect receives a fresh snapshot; heartbeats carry no domain data; completion sends `benchmark.completed` and closes cleanly; events contain no environment values, authorization headers or raw provider bodies; a slow or disconnected browser does not block writes or cancel attempts.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 3: History list and detail with real data

Description: a paginated, status-filtered history API plus `/history` and `/history/[id]` backed by it, with reattachment for running benchmarks and immutable snapshots. Status filter and pagination only; no date, provider or model filters in this slice.

- [x] Add `BenchmarkRepository.list(criteria)` and its SQLite implementation: 1-based `page`, `pageSize` (default 20, max 100), optional `status`, ordered by `startedAt DESC, id DESC`, returning items plus `totalItems`.
- [x] Create `application/find/BenchmarkLister.ts` returning the pagination envelope; `422` for invalid pagination, out-of-range `pageSize` or unknown status values.
- [x] Add `GET` to [benchmarks/index.ts](../../../src/pages/api/benchmarks/index.ts): response `{ items, page, pageSize, totalItems, totalPages }` where items are summary snapshots (id, prompt excerpt, status, started time, model count) with no response text. `GET /api/benchmarks/:id` keeps the full snapshot contract.
- [x] Frontend: `/history` fetches the real list with pagination controls and a status filter, prompt excerpt bounded, loading, error and empty states. `/history/[id]` fetches via `fetchBenchmark`, reattaches through `useBenchmarkStream` when the benchmark is non-terminal, and renders the not-found state on API `404`. Drop `mockHistory` from both history pages (analytics keeps its mocks until slice 006).
- [x] Composer: after the `202`, navigate to or render the benchmark by ID and open the stream (already from Phase 2; verify the history detail route is reachable and linked).
- [x] UI copies: pagination labels, status filter labels, excerpt ellipsis, and reconnect copy already in `ConnectionLostNotice`.
- [x] Tests:
  - `tests/http/benchmarks-history.e2e.test.ts`: pagination defaults and maximums; ordering `startedAt DESC, id DESC`; status filter composes; invalid pagination or unknown status means `422`; summary items omit response text; detail returns the full snapshot and `404` for an unknown ID.
  - UI extracted-logic tests: pagination/filter state transitions, prompt excerpt bounding, per-model summary counting.
  - Update `tests/http/historyPage.e2e.test.ts`, which currently asserts the mock-based page.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 4: Startup recovery and graceful shutdown

Description: on start, unfinished results become `interrupted` with their partial data preserved and aggregates recomputed, without replaying provider requests. On shutdown, the scheduler stops, active provider requests abort and terminal state flushes.

- [x] Extend `BenchmarkRepository` with `findNonTerminalResultIds()` and a transactional `reconcileInterrupted(...)` that sets `status = 'interrupted'`, `error_category = 'interrupted'`, `finished_at`, `revision = revision + 1`, preserving stored text, timings and usage, and recomputes each affected benchmark's aggregate and revision. Implement both in `SqliteBenchmarkRepository`.
- [x] Create `application/recover/InterruptedBenchmarksRecoverer.ts`: finds non-terminal results, reconciles them and their aggregates in one commit, idempotent on repeated runs, no provider calls and no invented metrics.
- [x] Wire the recoverer inside `createContainer` (after opening the DB, before any request is handled). Document in the module that migrations remain a manual pre-step (`npm run db:migrate`) so the operator ordering is explicit.
- [x] Graceful shutdown: register `SIGTERM`/`SIGINT` handling next to the container lifecycle: `AttemptScheduler.stop()` takes no new work, an abort hook in `OpenAiChatCompletionsGateway` cancels active provider requests, terminal state flushes, and the container closes cleanly. Attempts still queued when the process dies become `interrupted` via the recoverer on the next start, never replayed.
- [x] Tests:
  - Recovery integration suite (`tests/contexts/arena/benchmarking/application/recover/*.integration.test.ts`): every non-terminal state becomes `interrupted` with partial text and timings preserved; affected aggregates are recomputed; a second run is a no-op; no provider call is made; a benchmark with one succeeded and one interrupted result becomes `partial_failure`.
  - Shutdown unit tests: new dispatch stops, active work aborts, remaining queue is left for the recoverer.
  - E2E or integration check that restarting the server process against a dirty database marks unfinished attempts `interrupted` and leaves persisted history intact.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

## Next step

All four phases are implemented. Export the conversation and store it as `.agents/plans/2026_12_08-concurrent_comparison/2026_12_08-concurrent_comparison-conversation.md`.

Interrupted work reconciled on the next start, thanks to [Codely](https://codely.com) AI tooling. 🗂️ < 📡 < 🏁 < 🛟 < 🐢 💨
