---
name: "price_versions"
description: "Add the pricing bounded context: immutable, versioned USD prices attached to models, the admin price API and section, and a real hasApplicablePrice in the catalog."
created_at: "2026-12-02T16:09:25Z"

created_by:
  tool: "Claude Code"
  model:
    name: "DeepSeek V4 Pro"
    version: "4"
    reasoning_effort: "medium"

implemented_by:
  tool: "Claude Code"
  model:
    name: "Claude Opus"
    version: "5.5"
    reasoning_effort: "medium"

last_implementation_at: "2026-12-02T17:40:00Z"
has_completed_all_phases: "false"
---

# Plan — Price Versions (spec 002)

## Goal

Add the `pricing` bounded context so the operator can attach immutable, versioned USD prices to a model from `/admin`, choose the exact effective-from instant, and see which models have no applicable price. After this slice, `GET /api/catalog` reports a real `hasApplicablePrice`.

## Context

- Existing bounded contexts: `src/contexts/arena/catalog/` and `src/contexts/arena/shared/`; `pricing` is new.
- Layering conventions to follow: aggregate with `create`/`fromPrimitives`/`toPrimitives`, value objects with `static fromValue`, repository ports in `domain/`, use cases named `<Entity><Action>` with `execute(...)`, SQLite repositories named `SqliteXRepository` injected with `Kysely<Database>`.
- Manual composition root at `src/composition/container.ts` (no DI framework); `db`, `clock`, `uuidGenerator` are shared singletons.
- `CatalogFinder` currently hardcodes `hasApplicablePrice: false` at `src/contexts/arena/catalog/application/find/CatalogFinder.ts:35`.
- Migrations at `migrations/` (`0001_create_providers.ts`, `0002_create_models.ts`); the next one is `0003_create_model_prices`. Table types live in `src/contexts/arena/shared/infrastructure/persistence/sqlite/Database.ts`.
- HTTP error helpers in `src/pages/api/admin/providers/errorResponse.ts`; admin React islands in `src/components/admin/*.tsx`, mounted from `src/pages/admin.astro`.
- `decimal.js-light` is not installed yet (required by spec §4.2 for `PriceRate`).
- Source docs: `docs/pricing.md`, `docs/persistence.md` §3.3, `docs/api.md` §4, `docs/frontend.md` §6-8, `docs/testing.md`.

Open decision assumed (spec §8): duplicate `effective_from` for the same model is allowed and resolved by the documented tie-break (`created_at`, then `id`), not a uniqueness constraint. The remaining open questions are labelled as assumptions during implementation and do not block this slice.

## Phases

### Phase 1 — Pricing backend end to end (with validation)

Deliverable: migration + domain + persistence + use cases + API + `hasApplicablePrice`, runnable via the API, with complete validation and tests.

#### Public contracts

- **Database schema**: `model_prices` table (`id` TEXT PK, `model_id` TEXT NOT NULL REFERENCES `models(id)` ON DELETE RESTRICT, `input_usd_per_million` TEXT NOT NULL, `output_usd_per_million` TEXT NOT NULL, `effective_from` TEXT NOT NULL, `source_url` TEXT nullable, `note` TEXT nullable, `created_at` TEXT NOT NULL; index `(model_id, effective_from DESC)`; no `updated_at`).
- **Domain**: `PriceVersion` aggregate (`create`, `fromPrimitives`, `toPrimitives`), `PriceVersionId` (UUID), `PriceRate` (canonical decimal via `decimal.js-light`), `PriceEffectiveFrom` (UTC instant, normalizes explicit offset), port `PriceVersionRepository` (`save`, `findApplicable(modelId, at)`, `searchByModel(modelId)`), errors `InvalidPriceRate`, `InvalidPriceEffectiveFrom`.
- **Application services**: `PriceVersionCreator.execute(command)` where `command = { modelId, inputUsdPerMillion, outputUsdPerMillion, effectiveFrom, sourceUrl?, note? }`; `PriceVersionsFinder.execute({ modelId })`; `ApplicablePriceFinder.execute({ modelId, at })`; `CatalogFinder` modified to inject `ApplicablePriceFinder` and `Clock`, resolving the request instant once.
- **HTTP**: `POST /api/admin/prices` returns `201` (or `400`/`422`/`404`); `GET /api/admin/prices?modelId=` returns `200` with `modelId` required; `GET /api/catalog` items carry a real `hasApplicablePrice`.
- **Tests**: domain, application, persistence integration, and HTTP e2e suites (`tests/http/admin-prices.e2e.test.ts`), plus an updated `CatalogFinder.test.ts`.

#### To-do actions

- [x] Add the `decimal.js-light` dependency.
- [x] Create migration `0003_create_model_prices` (`up`/`down`) and add `ModelPricesTable` + `model_prices` to `Database.ts`.
- [x] Implement the `pricing/domain/` files (aggregate, value objects, repository port, errors).
- [x] Implement `SqlitePriceVersionRepository` (snake_case/camelCase mapping, `findApplicable` tie-break by `created_at` then `id`).
- [x] Implement `PriceVersionCreator` (validates the model through `ModelFinder`, maps `ModelNotFound` to `404`), `PriceVersionsFinder`, and `ApplicablePriceFinder`.
- [x] Wire the pricing repository and use cases into `container.ts`; update `CatalogFinder` to set `hasApplicablePrice` per model at the request instant.
- [x] Implement `POST /api/admin/prices` and `GET /api/admin/prices?modelId=` (inline Zod schemas, shared error envelope).
- [x] Write domain, application, persistence, and HTTP tests covering all validation scenarios in spec §6.
- [x] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest commit messages. Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2 — Prices section in `/admin`

Deliverable: the operator creates and lists prices from the browser, sees models without an applicable price, and understands immutability.

#### Public contracts

- **UI**: React island `src/components/admin/PricesSection.tsx` (list + creation form), mounted in `admin.astro` (also fixing the duplicated `.table-scroll` rule found there).
- **UI text copies**: immutability explanation, empty/loading/error/disconnected states, price labels carrying model + `USD` + "per one million tokens".
- **Formatting**: helper for USD rate and dates that never passes a rate through `Number`.
- **Tests**: extracted-logic `.test.ts` plus e2e coverage (flip of `hasApplicablePrice`, no credentials leaked).

#### To-do actions

- [ ] Implement `PricesSection.tsx`: list grouped/filtered by model (input/output USD per million, effective date, created time, source/note, newest first) and a list of models with no applicable price.
- [ ] Implement the creation form: model selector (preselected when opened from a model row), rates + effective date, value preservation after a validation error, no credential field.
- [ ] Add immutability copy (no edit/delete) and empty/loading/error/disconnected states; keep tables usable on narrow screens.
- [ ] Mount `PricesSection` in `admin.astro` and fix the duplicated `.table-scroll` rule.
- [ ] Write extracted-logic tests and extend e2e coverage.
- [ ] Verify the changes in terms of typechecking, linting and tests using the project's verification command (look it up in the AGENTS.md file or the project configuration). Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest commit messages. Do NOT proceed to the next phase until the user explicitly asks.

## Next step

Implement Phase 2 — Prices section in `/admin`. The pricing backend landed with prices locked down by 🐢 💨 (Turbotuga™, [Codely](https://codely.com)'s mascot) 🚀.
