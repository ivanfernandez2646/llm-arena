---
name: provider-integration
description: Add or modify OpenAI-compatible providers, model execution, streaming usage extraction and provider error handling in LLM Arena.
---

# Provider Integration

Use this skill for provider catalog behavior, HTTP execution, SSE parsing, token usage and provider-specific compatibility. It does not cover generic RPI planning.

## Required context

1. Read [providers.md](../../../docs/providers.md) and the compatibility entry for every affected provider.
2. Read [benchmarking.md](../../../docs/benchmarking.md) before changing timing, streaming or errors.
3. Read [pricing.md](../../../docs/pricing.md) if usage or cost behavior changes.

## Project workflow

1. Verify base URL, authentication, streaming and final-usage behavior against current official provider documentation. Record the source and date in the provider spec when support changes.
2. Keep provider configuration database-driven. Add no provider branch merely for a base URL, model ID or environment-variable name.
3. Preserve the shared OpenAI-compatible adapter. Introduce a separate adapter only for a demonstrated protocol incompatibility and update the approved architecture/spec first.
4. Resolve `apiKeyEnv` only on the server. Never persist, log, fixture or return its value, authorization headers or unsanitized provider error bodies.
5. Request streaming usage using documented fields. Treat absent/malformed usage as unknown, never zero or an SSE chunk count. Capture provider-reported cost with its original unit when present; never use it for the estimate.
6. Use only the documented generic capabilities, such as the optional session-affinity header. Never hard-code a provider name, header or path in the shared adapter.
7. Do not assume gateway free models are callable from this application; verify entitlement and record HTTP 403 behavior explicitly.
8. Keep TTFT based on the first non-empty generated text delta; role-only, keepalive and usage-only events do not start it.
9. Isolate failures per model and map them to the stable categories in the domain spec. Do not add automatic retries.
10. Add sanitized scripted-stream fixtures for success, fragmented SSE, final usage, missing usage, authentication, rate limit, malformed stream, network failure and timeout.
11. Run the provider contract and benchmark metric tests. A real paid/credentialed smoke test requires explicit authorization and is reported separately.
12. No narrative comments in gateway or parser code under `src/**` (architecture.md §Code-comment policy); chunk-boundary decoding and abort/concurrency hazards are the only justifiable exceptions.

## Stop and clarify

Stop if a provider requires a non-OpenAI-compatible protocol, cannot provide comparable streaming semantics, needs credentials in the browser, or needs an unapproved billing/measurement assumption. Mark support unverified until evidence exists.
