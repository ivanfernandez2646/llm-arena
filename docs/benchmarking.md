# Benchmarking and Measurement

## 1. Measurement goals

A benchmark executes the same prompt and common settings once per selected model. It measures each request independently and preserves failures as useful reliability samples. All selected models are scheduled together, with bounded concurrency; no automatic retries or hidden repetitions are allowed.

Provider protocol details and verified compatibility limits live in [providers.md](providers.md).

## 2. Execution defaults

The normal UI exposes only prompt and model selection. The server materializes a common-settings snapshot before dispatch.

| Setting | Initial decision |
| --- | --- |
| Streaming | Required for comparable TTFT; request OpenAI-compatible streaming with usage when supported. |
| System prompt | Empty unless a future common application default is explicitly introduced. |
| Temperature and optional tuning | Omitted rather than assigning provider-specific values. |
| Maximum output | If a common limit is required for provider compatibility, it must be identical for every attempt and stored in the snapshot; the exact compatible field/value is an implementation-plan validation item. |
| Per-attempt timeout | 120,000 ms by default, configurable server-side without per-benchmark UI controls. |
| Dispatch concurrency | 4 attempts by default, configurable server-side. Additional attempts remain pending. |
| Session affinity | Send `x-opencode-session` with the benchmark ID only when the provider enables it. |
| Automatic retries | None. |

The timeout starts at actual request dispatch, not while queued. Queue wait is not included in TTFT or total provider response time. All effective defaults must be resolved before implementation rather than silently varying per model.

## 3. Time sources and points

Use `performance.now()` or an equivalent monotonic high-resolution clock for durations. UTC wall-clock timestamps are for ordering, filtering and audit only.

For each attempt record:

- `t0`: immediately before initiating the provider HTTP request, after local validation and credential resolution.
- `tFirst`: when the first non-empty generated text delta is decoded.
- `tEnd`: when the terminal provider stream has completed and any final usage event has been processed.
- Wall-clock dispatch/completion timestamps for history.

Role-only deltas, SSE comments, keepalives, empty content and usage-only terminal events do not establish TTFT. If a provider exposes only hidden reasoning before visible text, TTFT means time to first visible text and this limitation must not be mislabeled as total model computation latency.

## 4. Metric definitions

### Time to first token (TTFT)

```text
ttft_ms = round(tFirst - t0)
```

TTFT is unavailable if no generated text arrives. A failed/timed-out attempt may have a valid TTFT.

### Total response time

For a successful attempt:

```text
total_response_time_ms = round(tEnd - t0)
```

For unsuccessful attempts, record terminal elapsed time using the same `t0` and terminal instant, but label it as elapsed time in the UI and exclude it from successful-performance aggregates. This retains diagnostic information without treating failures as comparable complete responses.

### Generation throughput

```text
generation_seconds = (tEnd - tFirst) / 1000
generation_tokens_per_second = output_tokens / generation_seconds
```

Return throughput only for successful results when provider-reported output tokens exist and `generation_seconds > 0`; otherwise it is null.

This is an end-to-end generation-rate approximation: provider usage normally includes the first token in `output_tokens`, while the denominator begins after it. The API/UI label is **generation tokens/s**, not a claim of hardware-only decode throughput. TTFT is reported separately.

### Token usage

- Use the final provider-reported input and output usage values when valid.
- Do not infer token counts from SSE chunk count or character length.
- Missing input/output usage remains null with its source marked unavailable.
- Usage from a partial failed stream may be stored if the provider explicitly reported it, but must not be presented as a complete successful response.

### Estimated cost

Calculate after final usage using the immutable price snapshot and [pricing.md](pricing.md). Cost availability does not determine benchmark success.

## 5. Streaming parser contract

The OpenAI-compatible adapter must:

- Incrementally decode UTF-8 and parse SSE across arbitrary network chunk boundaries.
- Handle CRLF/LF event boundaries, multiline data fields, comments and the terminal `[DONE]` sentinel.
- Ignore benign role/empty deltas while preserving text order exactly.
- Accept final usage in the provider-documented streaming form and reject malformed usage without replacing it with zero.
- Detect a stream that ends without a valid terminal state instead of treating every EOF as success.
- Stop and classify work on local abort/timeout.
- Avoid logging response streams, authorization headers or credential values by default.

A non-streaming response must not be used to fabricate TTFT. If the adapter cannot establish a valid streaming response, the attempt fails as `invalid_response` or an explicitly categorized compatibility failure.

## 6. Lifecycle and persistence

Result transitions:

```text
pending -> running -> streaming -> succeeded
                         |          failed
                         |          timed_out
running -> failed | timed_out
pending/running/streaming -> interrupted (process recovery only)
```

The adapter emits content/progress independently of persistence. Persist enough checkpoints to retain useful partial output on failure, and always perform a final atomic result update with terminal state, text, metrics, usage and cost. Every persisted update increments the result revision used by live events.

After every terminal update, recalculate the aggregate benchmark status. Emit the completion event only after the final database commit.

## 7. Failure classification

| Condition | Category/status |
| --- | --- |
| Referenced environment variable missing/empty | `configuration`, failed before dispatch. |
| HTTP 401 or 403 | `authentication`. |
| HTTP 429 | `rate_limit`. |
| Local timeout/abort, HTTP 408 or 504 | `timeout`; retain source/status details to distinguish local from provider timeout. |
| DNS, connection reset or transport failure | `network`. |
| Malformed SSE/usage or missing terminal semantics | `invalid_response`. |
| Other provider HTTP 4xx/5xx | `provider`, retaining safe HTTP status/request ID. |
| Previous process left attempt unfinished | `interrupted`. |
| Unclassified failure | `unknown`. |

One attempt's failure does not reject the shared `Promise` for the whole benchmark or cancel peers. Safe errors are persisted and returned; raw bodies require sanitization and are not exposed by default.

## 8. Concurrent execution

- Validate and insert the benchmark plus every pending result in one transaction before dispatching work.
- A bounded scheduler starts attempts up to the configured concurrency. `t0` is taken by each attempt only when its turn starts.
- Provider streaming is asynchronous; no synchronous database write may block consumption of another provider's stream.
- Browser disconnect stops only that SSE subscription, not provider attempts.
- On graceful shutdown, stop scheduling new attempts and abort active ones. Reconcile any remaining non-terminal state on restart without replaying requests.

The initial scheduler is in-process because deployment is one long-lived Astro Node process. Distributed execution is out of scope.

## 9. Comparability limitations

Results from different providers are not perfectly controlled scientific benchmarks. Provider-side queueing, network geography, model defaults, hidden reasoning, rate limits and tokenizer differences can affect results. The UI should communicate these limitations and show sample counts. A single run is one observation; repeated explicit benchmarks provide more samples through history/analytics.

## 10. Open validation items

- Confirm final-usage streaming behavior for each initial provider and adapt only through documented OpenAI-compatible fields.
- Confirm whether a common output-limit field is accepted by all selected providers; do not silently fall back to different per-provider limits.
- Record real-account smoke-test evidence before marking a provider as verified in the UI or documentation.
