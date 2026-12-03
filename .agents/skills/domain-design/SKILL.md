---
name: domain-design
description: Compose LLM Arena aggregates, value objects, use cases and composition wiring for catalog, pricing, benchmarking and analytics slices following tell-don't-ask and injected boundaries.
---

# Domain design

> [!CRITICAL]
> **No comments in `src/**` TypeScript** (architecture.md §Code-comment policy). Names, types and the `docs/` criteria carry the context; a comment that restates a documented formula, cites a spec section (`docs/benchmarking.md §4`) or narrates intent is a defect, not documentation. The single exception is a genuinely tricky process a reader could not reconstruct (subtle SQLite behavior, concurrency or ordering hazards). If you are about to write one, delete it and let the name or the docs carry the meaning.
>
> **Domain and application code never throws a plain `Error`** — above all in the domain layer, also in application use cases. Every failure mode is a named, typed error class in its own file inside the context's `domain/` (for example `ModelNotFound`, `InvalidPriceRate`, `DuplicateModelResult`), with `this.name` set to the class name, so callers can branch on the type instead of parsing messages. Grep for `new Error(` in domain/application before finishing; each remaining occurrence is a bug. Infrastructure may keep plain `Error` only for programmer-misuse guards that no caller branches on.

## Required context

Read [domain-model.md](../../../docs/domain-model.md) and the persistence representation in [persistence.md](../../../docs/persistence.md). Follow the naming rules in the repository root AGENTS.md.

## Composition rules

0. Application and domain TypeScript under `src/**` carries **no comments** (docs/architecture.md §Code comments). Names, types and the docs carry the context; the only exception is a comment explaining a genuinely tricky process a reader could not reconstruct (subtle SQLite behavior, concurrency or ordering hazards). Review your diff before finishing: every comment you added must be justified by that exception, not by "it explains the rule".
1. Aggregates receive **already-instantiated value objects**: `create`/`update`/domain methods take `ProviderName`, `ProviderBaseUrl`, `ExternalModelId`, etc., never raw strings. The aggregate trusts its inputs and stays free of validation logic; the use case instantiates the value objects and swallows the validation responsibility.
2. The only place value objects are built from raw strings is `fromPrimitives` (persistence rehydration, infrastructure → domain). It must still validate stored data: corrupt rows surface as domain errors, not silently coerced values.
3. Expose scalar access through getters (`get name(): string`) and `toPrimitives()`; do not leak value-object internals into HTTP responses.
4. Use case constructors receive **ports only**: the repository port plus the shared boundaries they need (`Clock`, `UuidGenerator`, future environment lookup). No default `() => new Date()` or inline `crypto.randomUUID()` inside application or domain code.
5. The composition container wires concrete implementations (`SystemClock`, `CryptoUuidGenerator`) and exposes them as optional `ContainerDependencies` overrides for tests. Test doubles live as `__mocks__/<Port>Mock.ts` next to the interface in the shared kernel.
6. IDs are always generated server-side; the browser never produces or pre-assigns identifiers.
7. Shared kernel ports (`src/contexts/arena/shared/domain/`) are interfaces named after the concept (`Clock`, `UuidGenerator`); implementations live in `shared/infrastructure/` named after their technique (`SystemClock`, `CryptoUuidGenerator`).
8. Domain rule violations that map to HTTP 422 (`InvalidProviderUrl`, `InvalidApiKeyEnv`, …) extend `InvalidArgumentError` so the HTTP layer maps them with a single check; unique-state conflicts (`<Aggregate>NameAlreadyExists`) are separate classes thrown by use cases after a port query, mapped to 409.
9. Case-insensitive uniqueness is enforced in two layers: the unique `COLLATE NOCASE` index protects the store, and the repository performs explicit case-insensitive lookups (SQLite column comparisons are BINARY; the NOCASE collation only lives on the index); see the database skill for the persistence nuance.
10. Tell-don't-ask applies to state changes too: use cases hand the aggregate a change set of value objects and let it produce the new instance (`update`, idempotent `deactivate`); they never mutate aggregate fields directly.

## Stop and clarify

Stop before moving value-object construction into the aggregate constructor, generating identifiers in the browser, adding a second time source, or letting one context import another context's infrastructure.
