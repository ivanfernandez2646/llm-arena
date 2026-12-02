---
name: testing
description: Add or modify Vitest coverage for LLM Arena metrics, pricing, SQLite, OpenAI-compatible streams, API/SSE contracts and critical UI behavior.
---

# Testing

## Required context

Read [testing.md](../../../docs/testing.md) plus the specification for the behavior under test. Tests must encode the documented semantics, not redefine them silently.

## Project workflow

1. Place pure metric, price, analytics and state-transition cases in Vitest Node unit tests with injected clocks, IDs and environment lookup.
1b. Fixtures are mother classes with static methods: `random(overrides?: Partial<Primitives>)` returning randomized valid primitives and `create(overrides?)` returning the aggregate. Never loose functions and never a plain `primitives()` factory. Use mothers everywhere a subject is needed except tests of the mother's own class; call constructors/domain factories directly only in unit tests of that class.
1c. Mothers delegate randomness to the shared `MotherCreator` class in `tests/support/` (faker.js, dev dependency): `MotherCreator.uuid()`, `.word()`, `.isoInstant()`. Avoid pinned literal data in mothers; when a field's domain rule would fight a random value (URL schemes, env-identifier patterns, cross-field invariants), keep it deterministic in the mother and document why inline. Assertions must compare against the mother's own generated values (`original.toPrimitives().name`) instead of literals.
2. Use real temporary SQLite for repositories, migrations, seeds and analytics integration. Do not claim a mock proves SQL or WAL behavior.
3. Script OpenAI-compatible responses with Node fetch/Web Streams. Fragment SSE at arbitrary byte boundaries, including UTF-8 characters; include final/missing/malformed usage and terminal errors.
4. Never call a real provider or require credentials in the normal suite. Sanitize any recorded fixture and treat it as untrusted data.
5. Assert stable error categories and explicitly scan public API/SSE/log outputs for sentinel credentials, authorization headers and unsafe raw bodies.
6. Test unknown versus zero, snapshot immutability, no automatic retries, per-model failure isolation, queue-independent timestamps and reconnect from persisted state.
7. For analytics, use hand-calculated mean/p50/p95 fixtures and verify populations/missing counts rather than only checking response shapes.
8. Restore globals, fake clocks and environment stubs after each test. Keep test databases isolated and independent of execution order. HTTP e2e tests share one standalone server and database, so keep `fileParallelism: false` in vitest.config.ts and avoid destructive schema changes in tests that run after others.
9. Run the relevant complete suites and TypeScript checks. State exact failures or skipped checks in the final report.

## Manual provider checks

Live smoke tests are separate, explicitly authorized, low-cost verification. Never make them a hidden test-setup step or claim provider support solely because mocked tests pass.
