---
name: testing
description: Add or modify Vitest coverage for LLM Arena metrics, pricing, SQLite, OpenAI-compatible streams, API/SSE contracts and critical UI behavior.
---

# Testing

## Required context

Read [testing.md](../../../docs/testing.md) plus the specification for the behavior under test. Tests must encode the documented semantics, not redefine them silently.

## Project workflow

1. Place pure metric, price, analytics and state-transition cases in Vitest Node unit tests with injected clocks, IDs and environment lookup.
2. Use real temporary SQLite for repositories, migrations, seeds and analytics integration. Do not claim a mock proves SQL or WAL behavior.
3. Script OpenAI-compatible responses with Node fetch/Web Streams. Fragment SSE at arbitrary byte boundaries, including UTF-8 characters; include final/missing/malformed usage and terminal errors.
4. Never call a real provider or require credentials in the normal suite. Sanitize any recorded fixture and treat it as untrusted data.
5. Assert stable error categories and explicitly scan public API/SSE/log outputs for sentinel credentials, authorization headers and unsafe raw bodies.
6. Test unknown versus zero, snapshot immutability, no automatic retries, per-model failure isolation, queue-independent timestamps and reconnect from persisted state.
7. For analytics, use hand-calculated mean/p50/p95 fixtures and verify populations/missing counts rather than only checking response shapes.
8. Restore globals, fake clocks and environment stubs after each test. Keep test databases isolated and independent of execution order.
9. Run the relevant complete suites and TypeScript checks. State exact failures or skipped checks in the final report.

## Manual provider checks

Live smoke tests are separate, explicitly authorized, low-cost verification. Never make them a hidden test-setup step or claim provider support solely because mocked tests pass.
