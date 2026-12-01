# Testing Specification

## 1. Goals and principles

Vitest is the mandatory test runner. The suite must prove measurement semantics, money arithmetic, persistence invariants and provider failure isolation without real provider credentials or paid API calls.

Prefer a small number of behavior-focused tests at the appropriate boundary over mocks of every internal function. Production application code, migrations and seeds are outside Phase 0; this document defines their future verification contract.

## 2. Test layers

| Layer | File suffix | Runner/environment | Responsibility |
| --- | --- | --- | --- |
| Pure unit | `.test.ts` | Vitest, Node environment | Metrics, pricing, validation, error mapping, analytics calculations and state transitions. |
| Provider contract | `.test.ts` | Vitest, Node fetch/Web Streams with scripted responses | OpenAI-compatible request formation, fragmented SSE parsing, usage extraction, timeouts and error classification. |
| Persistence integration | `.integration.test.ts` | Vitest with a real temporary SQLite database | Repositories, transactions, migrations, seeds, snapshots and analytics queries. |
| HTTP/API integration | `.e2e.test.ts` | Vitest against Astro endpoint handlers or the standalone test server | Validation, status codes, JSON contracts, benchmark creation, reattachment and admin behavior. |
| UI behavior | `.test.ts` | Vitest for extracted interactive logic; browser checks for critical flows | Composer selection, admin forms, unknown-value formatting, filters, live-event reconciliation and accessibility states. |

A `.test.ts` file never opens a database or a network connection. `.integration.test.ts` may use a real temporary SQLite file. `.e2e.test.ts` exercises the HTTP layer. No suite calls a real provider, regardless of suffix.

A full browser automation tool may be selected during implementation planning if manual/browser checks are insufficient. It is not silently added as a Phase 0 stack decision.

## 3. Deterministic boundaries

Introduce explicit interfaces for:

- Monotonic and wall clocks.
- Provider HTTP/streaming gateway.
- ID generation.
- Database location/connection.
- Environment-variable lookup.
- Live-event publication.

Unit tests inject these boundaries rather than relying on real network latency. Do not assert exact real-world millisecond timings in tests.

Node 24 `Response`, `ReadableStream` and `AbortSignal` behavior can be exercised with in-memory streams. Split SSE fixtures at arbitrary byte boundaries, including inside multi-byte UTF-8 characters, to prove correct incremental decoding.

## 4. Required unit coverage

### Benchmark metrics

Test at least:

- TTFT measured from actual request dispatch, excluding queue wait and role-only/keepalive chunks.
- First non-empty output delta starts TTFT exactly once.
- Total time ends at the terminal stream state after final usage processing.
- Throughput formula, unknown usage and zero/negative generation interval.
- Wall-clock changes do not affect monotonic durations.
- Partial text and TTFT survive timeout/failure.
- No automatic retry occurs.
- Queueing one model does not shift another model's dispatch timestamp.

### Pricing

Test at least:

- Exact decimal arithmetic with very small and high-precision rates.
- Input plus output formula and zero rates.
- Price selection at exact effective-from boundaries.
- Missing price and missing either usage dimension remain unavailable.
- Genuine zero usage remains distinguishable from unknown.
- Snapshot rates are used after a newer price is created.
- Aggregation never treats unavailable cost as zero.
- Provider-reported cost keeps its unit, never replaces the estimate and never enters aggregates.
- Display rounding never feeds back into persisted or aggregate values.

### Analytics

Use a fixed dataset with known expected mean, p50 and p95 values, including linear interpolation between ranks. Verify empty/singleton populations, null metrics, mixed success/failure results, timeout/rate-limit categories, filter boundaries and missing-cost denominators.

### Domain transitions

Cover every allowed result/benchmark transition, all-success/partial/all-failed aggregates, duplicate terminal event idempotence and startup reconciliation to `interrupted`.

## 5. Provider contract tests

Use scripted OpenAI-compatible responses; never call OpenCode Go, Gemini, OpenRouter or another live service in the normal suite.

Fixtures must cover:

- Authorization header and exact model/prompt/common-settings request mapping.
- Streaming content split across chunks and SSE events split across network reads.
- Role-only deltas, empty deltas, comments/keepalives, final usage and `[DONE]`.
- Usage present, absent and malformed, including provider-reported cost in USD and in credits.
- Provider stream ending unexpectedly.
- Non-2xx authentication, rate-limit and server responses.
- Network failure before/after first content.
- Timeout abort while queued work continues for other models.
- Safe error mapping without secret/header/raw-body leakage.

Provider-specific recorded fixtures must be sanitized and treated as untrusted data. Compatibility verification with a real account is a separate manual smoke test requiring explicit credentials and is never a CI prerequisite.

## 6. Persistence integration tests

Each test file receives an isolated temporary database. Run real migrations before repository tests; do not substitute an in-memory fake for migration/foreign-key behavior.

Required scenarios:

- Clean database migrates to the expected migration version.
- Upgrade from each supported prior fixture preserves data.
- Foreign keys and uniqueness rules reject invalid records.
- Benchmark plus initial results commit atomically.
- Final result and aggregate status updates remain consistent.
- Seeds run repeatedly without duplicates and without overwriting operator edits.
- Deactivation preserves history and current snapshots remain immutable.
- Concurrent result revisions do not regress to stale state.
- A terminal event projects an `analytics_samples` row; duplicate or older revisions are ignored.
- Analytics reconciliation fills missing samples and does not duplicate existing ones.
- Analytics query results match the pure reference calculations.
- Database restart/reopen retains committed benchmark state.

Whether file-backed or in-memory SQLite is used per test, at least one suite must exercise a real file and WAL/reopen behavior.

## 7. API and UI tests

API tests verify every route's success and validation contract, pagination, unknown IDs, uniqueness conflicts, credential-reference redaction, benchmark acceptance before provider completion and analytics filter validation.

SSE tests verify initial snapshot, ordered revisions, reconnect snapshot, heartbeat/clean completion and the absence of secrets. A slow or disconnected browser must not cancel other provider attempts.

UI tests prioritize:

- Arbitrary model subset selection and prevention of invalid duplicate submission.
- Pending/streaming/success/failure rendering for independent models.
- Clear `0` versus unavailable values.
- Admin forms never asking for API-key values.
- Price-version creation rather than mutation.
- History preserving original labels/settings.
- Accessible names, keyboard navigation and non-color-only statuses.

## 8. Fixtures and isolation

- Keep fixtures minimal, English-language and free of real credentials or personal data.
- Use obvious sentinel environment values only in redaction tests; never print environment inventories.
- Restore mocked globals, clocks and environment lookups after every test.
- Avoid inter-test dependence on execution order or a shared development database.
- Do not record live provider responses into version control without sanitization and review.

## 9. Quality gates

Implementation plans should provide scripts for the complete Vitest run and TypeScript checking. A change is ready only when relevant unit/integration/API tests and type checking pass and the actual outputs are reported honestly.

Critical metric, pricing and state-transition branches should be exhaustively specified rather than chasing a global coverage percentage. A skipped, unrun or failed suite must be reported as such.

## 10. Manual verification

Before claiming live provider support, run an explicitly authorized smoke test per provider using a low-cost prompt and document the provider/model/date, streaming usage behavior and observed limitations. This complements but never replaces deterministic automated tests.
