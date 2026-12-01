# Spec 004 — Concurrent Comparison, SSE and History

## 1. Goal and visible outcome

The operator can select any subset of active models, start one benchmark, watch every result progress live and independently, reconnect after a reload, and browse the persisted history afterwards.

After this slice the product delivers its core comparison workflow: bounded concurrent execution, server-sent progress, a detail view with immutable snapshots and a paginated history.

## 2. In scope / out of scope

In scope:

- Bounded in-process scheduler with `DISPATCH_CONCURRENCY`.
- Multiple models per benchmark, one result per selected model.
- Live domain events for partial progress, terminal results and aggregate changes.
- SSE endpoint `GET /api/benchmarks/:id/events` and the broker that projects events.
- `GET /api/benchmarks` with pagination, status and date filters.
- `/` multi-model composer with live per-model result cards.
- `/history` list and `/history/[id]` detail with reattachment.
- Startup recovery of non-terminal results and graceful shutdown.
- Concurrency, SSE, recovery, history and UI tests.

Out of scope:

- Analytics and aggregates; slice 005.
- Automatic retries, repetitions and provider fallback.
- Distributed queues, multiple processes or horizontal scaling.
- Retention, archive, hard deletion and authentication.
- Arbitrary historical SSE replay; the persisted snapshot is authoritative.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [benchmarking.md](../benchmarking.md) | §1 measurement goals, §2 execution defaults, §3 time points, §6 lifecycle, §7 failure isolation, §8 concurrent execution, §9 comparability |
| [domain-model.md](../domain-model.md) | §2.4–2.5, §4 cross-entity invariants, §5 process recovery, §6 event projection |
| [persistence.md](../persistence.md) | §4 integrity and transactions, §6 migrations, §8 startup recovery |
| [api.md](../api.md) | §5 benchmarks and SSE, §8 concurrency and persistence |
| [frontend.md](../frontend.md) | §2 navigation, §3 composer, §4 history, §7 shared states, §8 accessibility |
| [architecture.md](../architecture.md) | §4 process model, §5 module boundaries, §6 execution flow |
| [requirements.md](../requirements.md) | REQ-RUN-03 to REQ-RUN-09, REQ-HIS-01 to REQ-HIS-03 |
| [testing.md](../testing.md) | §2 layers, §4 domain transitions, §6 persistence, §7 API, SSE and UI |

## 4. Contract

### 4.1 Scheduler and multi-model start

- `BenchmarkStarter` accepts one or more unique active model IDs. Every model and its provider must be active at validation time.
- One transaction inserts the benchmark, its common-settings snapshot and one `pending` result per selected model before any dispatch.
- `AttemptScheduler` holds a queue and starts attempts up to `DISPATCH_CONCURRENCY` (default 4). Additional attempts stay `pending`.
- Each attempt takes `t0` when its turn starts, never at request acceptance.
- Starting one attempt or writing its checkpoint never blocks another provider stream. Database writes are short and never occur inside a chunk loop.
- A failing attempt never rejects the benchmark promise and never cancels peers.
- On graceful shutdown the scheduler stops taking new work, aborts active requests and flushes terminal state. Requests still queued become `interrupted` on the next start, not replayed.

### 4.2 Domain events for live progress

Adds to `contexts/arena/benchmarking/domain/`:

| Event | Published when |
| --- | --- |
| `BenchmarkResultUpdatedDomainEvent` | A result moves to `running`/`streaming` or a throttled checkpoint is committed. |
| `BenchmarkResultCompletedDomainEvent` | A result reaches a terminal state and the terminal transaction commits. |
| `BenchmarkAggregateUpdatedDomainEvent` | The benchmark status or revision changes without a new terminal result. |
| `BenchmarkCompletedDomainEvent` | Every result is terminal and the final aggregate commit succeeds. |

Every event carries the benchmark ID, result ID where applicable, the new revision and the safe projection fields the SSE layer needs. It never carries credentials, environment values, base URLs, authorization headers or raw provider bodies.

Publication rules:

- Events are published by the application layer after the transaction commits.
- Delivery is at-most-once over the in-process `EventEmitter`; there is no outbox, replay or event store.
- A failing or slow subscriber is logged and isolated. A slow browser never delays a database write.
- The broker registers one listener per event type, not one per connected client.

### 4.3 SSE endpoint

`GET /api/benchmarks/:id/events` implements [api.md](../api.md) §5:

| Event | Payload |
| --- | --- |
| `benchmark.snapshot` | Complete current persisted snapshot with the benchmark revision. Always sent on connection. |
| `result.updated` | Changed result projection with its monotonic result revision. |
| `benchmark.updated` | Aggregate status and benchmark revision. |
| `benchmark.completed` | Final aggregate snapshot. |
| `heartbeat` | Comment/event keepalive with no domain data. |

- On connection the broker registers the subscriber **before** reading the persisted snapshot. Events that arrive during the read are buffered and reconciled by revision, so a transition cannot fall between snapshot and subscription.
- Each event carries revisions; a client ignores events whose revision is not newer than what it has already applied.
- A reconnect receives a fresh snapshot. Historical event replay is not promised.
- Completion sends `benchmark.completed` and closes the stream cleanly.
- Headers: `Content-Type: text/event-stream`, no caching, no buffering; heartbeats detect dead connections.
- An unknown benchmark ID returns the standard `404` envelope before the stream starts.
- Events never contain secrets, environment values or raw provider error bodies.

`contexts/arena/benchmarking/infrastructure/eventBus/`:

| File | Responsibility |
| --- | --- |
| `SseHub.ts` | Subscriber registry per benchmark ID, snapshot coordination, heartbeat and clean close. |
| `SsePublisher.ts` | `DomainEventSubscriber` that maps domain events to SSE frames and fan-out. |
| `SseEventMapper.ts` | Pure mapping from event/result projections to the public SSE payload. |

### 4.4 History API

`GET /api/benchmarks` implements [api.md](../api.md) §5:

- `page` (1-based, default 1), `pageSize` (default 20, maximum 100), optional `status`, optional `from`/`to` on `started_at` with the analytics convention.
- Returns `items`, `page`, `pageSize`, `totalItems`, `totalPages`.
- Items are summary snapshots ordered by `startedAt DESC, id DESC`, with no response text.
- Invalid pagination or an inverted range returns `422`; an unknown status value returns `422`.

`GET /api/benchmarks/:id` keeps the complete persisted snapshot contract from slice 003.

### 4.5 Frontend

- `/` composer:
  - Prompt and arbitrary multi-select model picker grouped by provider; only active models with active providers.
  - No implicit model, no advanced parameters, no duplicate submission.
  - On `202`, the page navigates to or renders the benchmark by ID and opens `EventSource` on its events endpoint.
  - Each model renders an independent card: queued, running, streaming, succeeded, failed or timed out.
  - Partial text streams into the card without stealing focus or causing disruptive layout shifts.
  - Pending/unavailable metrics are labelled as such; unknown is never `0`.
  - Safe categorized errors are shown without raw bodies or headers.
  - Completion emphasizes cost, TTFT, total time and generation tokens/s; tokens and error details remain visible but secondary; provider-reported cost is secondary and unit-labelled.
- `useBenchmarkStream.ts` encapsulates `EventSource`, revision reconciliation, heartbeat handling, reconnect action, terminal close and cleanup on unmount.
- A disconnected or stale live region shows an explicit reconnect action and never pretends to be live.
- `/history` lists benchmarks newest first with creation time, bounded prompt excerpt, model count and status, plus pagination and status filter.
- `/history/[id]` shows the original prompt, common settings, original provider/model labels, every result with text, measurements, cost state, optional provider cost and errors. A running benchmark reattaches to the live stream. An invalid ID renders a not-found state.
- Later catalog edits never change labels, prices or snapshots in history.
- Navigation exposes the destinations that exist; `/analytics` is added in slice 005.
- Accessibility follows [frontend.md](../frontend.md) §8: landmarks, keyboard operation, visible focus, text/icon status, live-region announcements for completion and failure, no token-by-token announcements, responsive tables and reduced-motion support.

### 4.6 Startup recovery

`contexts/arena/benchmarking/application/recover/InterruptedBenchmarksRecoverer.ts`, executed after migrations and before serving:

1. Finds results in `pending`, `running` or `streaming`.
2. Sets `status = 'interrupted'`, `error_category = 'interrupted'`, `finished_at`, `revision = revision + 1`, preserving text, timings and usage already stored.
3. Recomputes each affected benchmark aggregate and revision.
4. Commits once and is idempotent on repeated runs.
5. Never replays a provider request, retries or invents metrics.

`BenchmarkRepository` gains `findNonTerminalResultIds()` and `reconcileInterrupted(benchmarkIds)` or equivalent transactional methods. `SqliteBenchmarkRepository` implements them.

## 5. Invariants

- A benchmark has exactly one result per selected model; selecting a model twice is a validation error.
- Every attempt shares the same prompt and common-settings snapshot.
- Concurrency is bounded by configuration; queue wait is excluded from TTFT and total provider time.
- `t0` is per attempt and is not shifted by queueing other models.
- One failure, timeout or malformed stream never cancels or alters another model's result.
- No automatic retry or hidden repetition exists.
- Each persisted change increments the result or benchmark revision; clients ignore stale revisions.
- SSE is published only after commit; persisted state is authoritative and a reconnect always re-reads it.
- Browser disconnect stops only that SSE subscription, never provider attempts.
- History and snapshots are immutable across later catalog and price edits.
- Recovery marks unfinished work `interrupted` and never replays requests.
- No event, response, log or fixture contains a credential or secret-bearing header.

## 6. Required test scenarios

**Scheduler** (`tests/contexts/arena/benchmarking/application/run/*.test.ts`):

- With concurrency 2 and four models, only two attempts start and the rest stay pending.
- Finishing one attempt starts the next queued attempt.
- `t0` of a queued attempt is later than `t0` of a started one and excludes queue time from its duration.
- One failing attempt does not cancel or reject peers.
- Shutdown stops new dispatches and aborts active work.

**Domain transitions** (`tests/contexts/arena/benchmarking/domain/*.test.ts`):

- All-success, partial-failure, all-failed and interrupted aggregate statuses.
- Duplicate terminal completion is idempotent.
- Terminal results never return to non-terminal.

**SSE** (`tests/http/benchmarks-sse.e2e.test.ts`):

- A connection receives `benchmark.snapshot` first.
- Result events arrive in revision order and duplicate/stale revisions can be ignored.
- A transition during snapshot reading is not lost.
- Reconnect receives a fresh snapshot reflecting persisted state.
- Heartbeats are emitted without domain data.
- Completion sends `benchmark.completed` and closes cleanly.
- Events contain no environment values, authorization headers or raw provider bodies.
- A slow or disconnected browser does not block writes or cancel attempts.

**History** (`tests/http/benchmarks-history.e2e.test.ts`):

- Pagination defaults and maximums; ordering by `startedAt DESC, id DESC`.
- Status and date filters compose; inverted range returns `422`.
- Summary items omit response text.
- Detail returns the full snapshot and a `404` for an unknown ID.

**Recovery** (`tests/contexts/arena/benchmarking/application/recover/*.integration.test.ts`):

- Every non-terminal state becomes `interrupted` with the preserved partial text and timings.
- Affected aggregates are recomputed; running it twice is a no-op.
- No provider call is made and no request is replayed.
- A benchmark with one succeeded and one interrupted result becomes `partial_failure`.

**Persistence** (`tests/contexts/arena/benchmarking/infrastructure/persistence/sqlite/*.integration.test.ts`):

- Atomic creation of N pending results.
- Concurrent terminal writes keep revisions monotonic and aggregates consistent.
- Close/reopen retains all results and snapshots.

**UI** (extracted logic `.test.ts` plus manual checks):

- Arbitrary subset selection, duplicate prevention and disabled submission while invalid/in flight.
- Independent per-model pending/streaming/success/failure rendering.
- Live text does not steal focus and completion is announced once.
- Disconnected state offers reconnect and stops claiming live status.
- History preserves original labels and settings after catalog edits.
- Keyboard, labels and non-color-only statuses hold.

## 7. Definition of done

- The operator selects several models, starts one benchmark and watches independent live results.
- Cancelling the SSE subscription does not stop provider attempts; reloading reattaches from persisted state.
- History lists and reopens benchmarks with immutable snapshots.
- Concurrency never exceeds the configured bound and queue wait is not counted in metrics.
- A process restart marks unfinished attempts `interrupted` and recomputes aggregates without replaying requests.
- Typecheck and all relevant suites pass with reported output.
- No automated test calls a real provider.

## 8. Risks and open decisions

- The in-process bus is at-most-once. A lost event can leave an open SSE view stale until the next event, a reconnect or a manual refresh; persisted state remains correct. Confirm this is acceptable for a local, single-user tool.
- SSE behind a buffering reverse proxy is a known deployment risk. The MVP assumes direct access or a proxy configured for streaming; document it in slice 006.
- Heartbeat interval, maximum connection lifetime and backpressure policy are implementation decisions; they must never block writes.
- Graceful-shutdown timeout versus in-flight provider requests is not fixed by the criteria; abort must be bounded.
- Recovery is global and synchronous at startup; a very large non-terminal set could delay readiness. The target history is modest.
- `EventSource` reconnects automatically, but the UI also offers an explicit reconnect. Confirm the desired interaction to avoid duplicate streams.
- The history date/provider/model filters are optional in this slice; only status and pagination are required. Confirm before adding them.
