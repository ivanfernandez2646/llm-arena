---
name: "Spec 001 - Provider and Model Catalog"
description: "End-to-end provider/model catalog: migration 0002, catalog domain, admin use cases, HTTP endpoints, /admin UI with React islands, public /api/catalog, seeds and tests."
created_at: "2026-12-02T00:00:00Z"

created_by:
  tool: "Claude Code"
  model:
    name: "GLM"
    version: "5.3-flash"
    reasoning_effort: "low"

implemented_by:
  tool: "Claude Code"
  model:
    name: "GLM"
    version: "5.3-flash"
    reasoning_effort: "low"

last_implementation_at: "2026-12-02T12:55:37Z"
has_completed_all_phases: "true"
---

# Spec 001 — Provider and Model Catalog (implementation plan)

## Goal

Deliver the provider and model catalog end to end: migration `0002_create_models`, catalog domain and use cases, administration HTTP endpoints, the public `GET /api/catalog` read model, and an `/admin` UI with React islands. No provider is called and no price or benchmark exists yet. Source of truth: [docs/specs/001-provider-model-catalog.md](../../../docs/specs/001-provider-model-catalog.md).

## Context

- Existing: `Provider` aggregate with read-only path: [src/contexts/arena/catalog/domain/Provider.ts](../../../src/contexts/arena/catalog/domain/Provider.ts), [ProviderRepository.ts](../../../src/contexts/arena/catalog/domain/ProviderRepository.ts), [SqliteProviderRepository.ts](../../../src/contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository.ts), [ActiveProvidersFinder.ts](../../../src/contexts/arena/catalog/application/find/ActiveProvidersFinder.ts), [migrations/0001_create_providers.ts](../../../migrations/0001_create_providers.ts).
- Greenfield: `Model` domain, all HTTP routes (`src/pages/api/` does not exist), `/admin` page, React islands (React is NOT installed yet), seed content (`seeds/0001_catalog.ts` is empty), `credentialConfigured`.
- Composition: [src/composition/container.ts](../../../src/composition/container.ts) wires config + db + use cases; pages may import composition and use cases, never repositories or infrastructure.
- Shared kernel to reuse: `UuidValueObject`, `StringValueObject`, `RequiredStringValueObject`, `AggregateRoot`, `InvalidArgumentError`; SQLite `KyselyFactory` (WAL/FK pragmas verified) and `Migrations`.
- Criteria followed: [persistence.md](../../../docs/persistence.md) §3.1-3.2, §4, §6, §7; [api.md](../../../docs/api.md) §1-§4; [domain-model.md](../../../docs/domain-model.md) §2.1-2.2, §4 (invariants 8-9); [frontend.md](../../../docs/frontend.md) §2, §6-§8; [providers.md](../../../docs/providers.md) §5; [testing.md](../../../docs/testing.md) §2, §6, §7.
- Verification command: `npm run typecheck` && `npm test` (Vitest runs unit, `.integration.test.ts` and `.e2e.test.ts` in one go; e2e boots the standalone server via `tests/setup/standaloneServer.ts`).
- Test conventions: tests mirror `src/` under `tests/`; mocks in `__mocks__/<Port>Mock.ts` next to the interface; fixtures as `<Subject>.mother.ts`; env values never in fixtures or output.

## Phases

### Phase 1 — Providers end to end (admin)

The operator lists, creates, edits and deactivates providers from `/admin` through the real HTTP endpoints and SQLite.

To-do:

- [x] Install `@astrojs/react`, `react`, `react-dom`; register `react()` in `astro.config.mjs`; add `jsx: "react-jsx"` handling in `tsconfig.json`.
- [x] Add the 5-route navigation to `src/layouts/Layout.astro` (`/`, `/history`, `/history/[id]`, `/analytics`, `/admin`) per frontend.md §2. (The header links the five destinations; `/history/[id]` is reached through `/history` because detail pages do not exist yet.)
- [x] Add value objects `ProviderName` (trimmed, non-empty, max 120), `ProviderBaseUrl` (absolute URL, HTTPS except `http://localhost`/`127.0.0.1`), `ProviderApiKeyEnv` (`^[A-Z][A-Z0-9_]*$`) in `catalog/domain/`.
- [x] Extend `Provider` aggregate with `create`, `update`, `deactivate` (idempotent), `fromPrimitives`, `toPrimitives`; `protocol` always `openai_chat_completions`, not user input.
- [x] Add domain errors: `ProviderNotFound`, `ProviderNameAlreadyExists`, `InvalidProviderUrl`, `InvalidApiKeyEnv`.
- [x] Extend `ProviderRepository` port to `save`, `find`, `search`, `existsByName`; implement in `SqliteProviderRepository` (case-insensitive unique name already in migration 0001).
- [x] Add use cases `create/ProviderCreator.ts`, `update/ProviderUpdater.ts`, `deactivate/ProviderDeactivator.ts`, `find/ProviderFinder.ts`, `search/ProviderSearcher.ts` (each `execute()`, ports only, no domain events).
- [x] Add HTTP routes `GET /api/admin/providers` (with `includeInactive`), `POST /api/admin/providers` (201), `PATCH /api/admin/providers/:id`; Zod validation, error envelope `{ error: { code, message, fields?, requestId } }`, duplicates 409, not found 404, validation 400/422 per api.md §2; `credentialConfigured` = `process.env[apiKeyEnv]` non-empty, computed server-side, value never returned/logged/stored; `protocol` returned as constant.
- [x] Create `src/pages/admin.astro` with the providers section: list (name, base URL, credential status, session-header flag, active state) and a create/edit React island form that preserves values on validation error and never asks for the API-key value; deactivation via `PATCH` with explicit confirmation text that the record disappears from new comparisons.
- [x] Tests: domain unit tests (value objects, name uniqueness ignoring case/spaces, URL rules), application tests with `ProviderRepositoryMock`, persistence integration tests against a real temp SQLite file, provider-part e2e tests.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (`npm run typecheck` && `npm test`). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2 — Models end to end (admin)

The operator manages models per provider from `/admin`, backed by migration 0002 and the seeded provider rows.

To-do:

- [x] Create migration `0002_create_models` exactly per persistence.md §3.2 / spec §4.1: `models(id TEXT PK, provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE RESTRICT, display_name TEXT NOT NULL, external_model_id TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_at, updated_at TEXT NOT NULL)`; indexes unique `(provider_id, external_model_id)` and `(provider_id, active)`. Do not alter `providers`.
- [x] Add `ModelsTable` + `models` entry to `src/contexts/arena/shared/infrastructure/persistence/sqlite/Database.ts`.
- [x] Add domain: `Model` aggregate (`create`, `update`, `deactivate`, `fromPrimitives`, `toPrimitives`), `ModelId`, `ModelDisplayName`, `ExternalModelId` value objects, `ModelNotFound`, `ModelAlreadyExists` errors; a model cannot be created for a missing provider; deactivation idempotent.
- [x] Add `ModelRepository` port (`save`, `find`, `search`, `existsByExternalId`) and `SqliteModelRepository`.
- [x] Add use cases `create/ModelCreator.ts`, `update/ModelUpdater.ts`, `deactivate/ModelDeactivator.ts`, `find/ModelFinder.ts`, `search/ModelSearcher.ts`.
- [x] Add HTTP routes `GET /api/admin/models?providerId=&includeInactive=`, `POST /api/admin/models` (201), `PATCH /api/admin/models/:id`; duplicate `(providerId, externalModelId)` returns 409; missing provider rejected.
- [x] Add the models section to `/admin`: list (provider, display name, external model ID, active state) and React island form; the provider select only offers catalog providers and warns when the selected provider is inactive.
- [x] Fill `seeds/0001_catalog.ts` idempotently with the four provider rows from providers.md §5 (OpenCode Console, OpenCode Go, Google AI Studio, OpenRouter; `api_key_env` names only, no values), never overwriting operator edits.
- [x] Tests: domain unit tests (empty display name/external model ID rejected), application tests (duplicate rejection, immutable fields preserved on update, idempotent deactivation), persistence integration tests (migration 0002 after 0001, unique pair, FK insert/delete, `active` check), models e2e tests (duplicate 409, create/update/deactivate codes).
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (`npm run typecheck` && `npm test`). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

### Phase 3 — Public catalog, shared states and full e2e

The public read model and the shared UI/accessibility contract complete the slice.

To-do:

- [x] Add `find/CatalogFinder.ts`: active models whose provider is active, with provider name and `hasApplicablePrice: false`.
- [x] Add public route `GET /api/catalog` per api.md §3 (model ID, display name, external model ID, provider ID/name, `hasApplicablePrice: false`); never exposes inactive records.
- [x] Apply shared UI states per frontend.md §7 across `/admin`: loading, empty (with next action), server/network error with retry of the UI request, disconnected state; validation errors adjacent to fields plus error summary. (Present since Phases 1-2; the island-rendered `.table-scroll`/`.field-error` styles moved to `is:global` so they actually reach the React content.)
- [x] Apply accessibility per frontend.md §8: semantic landmarks/headings/tables, keyboard-operable controls with visible focus, status conveyed beyond color, horizontally scrollable tables within their container. (Landmarks, skip link, focus-visible and reduced-motion live in `Layout.astro`; the disconnected live-event state does not apply until benchmarks exist.)
- [x] Complete `tests/http/admin-catalog.e2e.test.ts` covering spec §6 HTTP scenarios: full create/update/deactivate flows for providers and models, duplicate 409s, `credentialConfigured` with a sentinel env variable without echoing its value, `GET /api/catalog` excluding inactive records.
- [x] Verify no response, log or fixture contains an environment-variable value; no test calls a provider.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (`npm run typecheck` && `npm test`). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages (or pull request titles, when the phases are implemented through pull requests). Do NOT proceed to the next phase until the user explicitly asks.

## Next step

All phases of this plan are complete. Export this conversation (from the IDE) and store it as `.agents/plans/2026_12_02-spec_001_provider_model_catalog/2026_12_02-spec_001_provider_model_catalog-conversation.md`.

Providers wired end to end through `/admin` and the HTTP API by 🐢 💨 ⚡ (Turbotuga™, [Codely](https://codely.com)'s mascot)

Models and the seeded catalog landed in `/admin` by 🐢 💨 ⚡ 🗂️ (Turbotuga™ files the catalog, [Codely](https://codely.com)'s mascot)

The public catalog opens to composers thanks to [Codely](https://codely.com) AI tooling. 🛍️ < 🐢 💨 ⚡ 🗂️
