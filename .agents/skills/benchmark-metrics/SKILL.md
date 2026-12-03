---
name: benchmark-metrics
description: Preserve LLM Arena benchmark scheduling, lifecycle, TTFT, total latency, generation throughput and reliability semantics when changing execution code.
---

# Benchmark Metrics

## Required context

Read [benchmarking.md](../../../docs/benchmarking.md), the lifecycle invariants in [domain-model.md](../../../docs/domain-model.md), and [analytics.md](../../../docs/analytics.md) when aggregates are affected.

## Non-negotiable rules

- Take each attempt's `t0` at actual provider dispatch, after queue wait and local configuration resolution.
- Use an injectable monotonic clock for durations; wall time is only for audit/filtering.
- TTFT is the first non-empty generated text delta and is recorded once. Empty, role-only, keepalive and usage-only events do not count.
- Total successful response time ends after terminal stream/final usage processing.
- Generation tokens/s is provider-reported `output_tokens / ((tEnd - tFirst) / 1000)`, only for successful results with a positive interval. Otherwise return null.
- Never derive token usage from chunks, characters or a different model's tokenizer.
- A failed/timed-out result can retain partial text and TTFT; its elapsed time does not enter successful-performance aggregates.
- Queueing or failure of one model must not shift, reject or cancel another model's attempt.
- Do not automatically retry. Every sample corresponds to one explicit attempt.

## Change checklist

1. Identify which timestamp, population or state invariant the change affects.
2. Update the specification first if semantics intentionally change; do not silently alter formulas to make tests pass.
3. Preserve immutable common-settings/model/price snapshots and atomic terminal persistence.
4. Increment result revisions and emit completion only after the final commit.
5. Test role/empty chunks, no output, missing usage, zero interval, partial failure, timeout, queue delay, wall-clock jumps and process interruption.
6. Verify analytics still excludes non-successful results from performance percentiles while reliability includes every terminal attempt.
7. The formulas live in [benchmarking.md](../../../docs/benchmarking.md); do not copy them as comments into `src/**` TypeScript (architecture.md §Code-comment policy).

Report any provider limitation that makes a metric incomparable rather than inventing a fallback measurement.
