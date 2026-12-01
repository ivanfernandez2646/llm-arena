# Spec 001 — Provider and Model Catalog

## 1. Goal and visible outcome

The operator can create, edit and deactivate providers and models from `/admin`, and the public catalog exposes only active models whose provider is active.

After this slice the catalog exists end to end: migration, domain, use cases, HTTP endpoints, admin UI and the first real read model for the future composer. No provider is called and no price or benchmark exists yet.

## 2. In scope / out of scope

In scope:

- Migration `0002_create_models`.
- `catalog` domain: `Provider` aggregate behavior, `Model` aggregate, value objects, errors and repository ports.
- Application use cases for create, update, deactivate, find and search, for both providers and models.
- Administration endpoints in [api.md](../api.md) §4 and the public `GET /api/catalog`.
- `/admin` with provider and model sections, React islands for the forms.
- Unit, integration and end-to-end tests.

Out of scope:

- Prices and `hasApplicablePrice` real calculation; the field is `false` until slice 002.
- Domain events and the event bus.
- Benchmarks, providers calls and credentials resolution.
- Hard deletion, bulk import, automatic model discovery.
- Authentication.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [requirements.md](../requirements.md) | REQ-CAT-01 to REQ-CAT-05, REQ-CAT-07, REQ-CAT-08 |
| [domain-model.md](../domain-model.md) | §2.1 Provider, §2.2 ProviderModel, §4 invariants 8 and 9 |
| [api.md](../api.md) | §1 conventions, §2 envelope, §3 catalog, §4 administration |
| [frontend.md](../frontend.md) | §2 navigation, §6 administration, §7 shared states, §8 accessibility |
| [persistence.md](../persistence.md) | §3.1, §3.2, §4 transactions, §6 migrations, §7 seeds |
| [providers.md](../providers.md) | §5 catalog configuration |
| [testing.md](../testing.md) | §2 layers, §6 persistence, §7 API and UI |

## 4. Contract

### 4.1 Migration `0002_create_models`

Creates `models` exactly as specified in [persistence.md](../persistence.md) §3.2:

| Column | Type and constraints |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `provider_id` | `TEXT NOT NULL REFERENCES providers(id) ON DELETE RESTRICT` |
| `display_name` | `TEXT NOT NULL`, non-empty after trim |
| `external_model_id` | `TEXT NOT NULL`, non-empty after trim |
| `active` | `INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

Indexes: unique `(provider_id, external_model_id)` and `(provider_id, active)`.

`providers` is not altered. Its `protocol` column stays fixed to `openai_chat_completions`.

### 4.2 Domain

`contexts/arena/catalog/domain/`:

| File | Responsibility |
| --- | --- |
| `Provider.ts` | Aggregate root. `create`, `update`, `deactivate`, `fromPrimitives`, `toPrimitives`. |
| `ProviderId.ts` | UUID value object. |
| `ProviderName.ts` | Trimmed, non-empty, maximum 120 characters. |
| `ProviderBaseUrl.ts` | Absolute URL; `https` required outside an explicit `http://localhost`/`127.0.0.1` exception. |
| `ProviderApiKeyEnv.ts` | Environment-variable identifier: `^[A-Z][A-Z0-9_]*$`. |
| `ProviderRepository.ts` | Port: `save`, `find`, `search`, `existsByName`. |
| `Model.ts` | Aggregate root. `create`, `update`, `deactivate`, `fromPrimitives`, `toPrimitives`. |
| `ModelId.ts`, `ModelDisplayName.ts`, `ExternalModelId.ts` | Value objects. |
| `ModelRepository.ts` | Port: `save`, `find`, `search`, `existsByExternalId`. |
| `ProviderNotFound.ts`, `ModelNotFound.ts` | Domain errors. |
| `ProviderNameAlreadyExists.ts`, `ModelAlreadyExists.ts` | Conflict errors. |
| `InvalidProviderUrl.ts`, `InvalidApiKeyEnv.ts` | Validation errors. |

Rules:

- `Provider.name` is compared case-insensitively and trimmed.
- `Provider.protocol` is not modelled as user input; it is always `openai_chat_completions`.
- Deactivating an already inactive record is idempotent and returns the current state.
- A model cannot be created for a provider that does not exist.

### 4.3 Application

`contexts/arena/catalog/application/`:

```text
create/ProviderCreator.ts        update/ProviderUpdater.ts
deactivate/ProviderDeactivator.ts
find/ProviderFinder.ts           search/ProviderSearcher.ts
create/ModelCreator.ts           update/ModelUpdater.ts
deactivate/ModelDeactivator.ts
find/ModelFinder.ts              search/ModelSearcher.ts
find/CatalogFinder.ts
```

- Each use case exposes `execute()` and depends only on ports.
- `ProviderCreator` and `ProviderUpdater` validate the URL and the environment-variable name before saving.
- `CatalogFinder` returns active models whose provider is active, with provider name and `hasApplicablePrice: false`.
- No use case publishes domain events in this slice.

### 4.4 HTTP contract

Implements [api.md](../api.md) §4 and §3 without adding fields:

| Endpoint | Behavior |
| --- | --- |
| `GET /api/admin/providers?includeInactive=true` | List with `credentialConfigured` and `sendSessionHeader`. |
| `POST /api/admin/providers` | `201`, unique name, absolute HTTPS URL. |
| `PATCH /api/admin/providers/:id` | Partial update, including `active`. |
| `GET /api/admin/models?providerId=&includeInactive=true` | List models with provider reference. |
| `POST /api/admin/models` | `201`, unique `(providerId, externalModelId)`. |
| `PATCH /api/admin/models/:id` | Partial update, including `active`. |
| `GET /api/catalog` | Active models with active provider; `hasApplicablePrice: false`. |

Rules:

- `credentialConfigured` is `process.env[apiKeyEnv]` non-empty, computed server-side. The value is never returned, logged or stored.
- Validation failures return the envelope with field-level messages; duplicates return `409`.
- `protocol` is returned as a constant and is not client-selectable.
- Deactivation never deletes rows and never rewrites anything historical.

### 4.5 Administration UI

- `/admin` has two sections: providers and models, each with a list and a create/edit form.
- Provider list: name, base URL, credential-reference status, session-header flag, active state.
- Model list: provider, display name, external model ID, active state.
- Forms use React islands, keep entered values after a validation error and never render the environment-variable value.
- Deactivation requires explicit confirmation and explains that the record disappears from new comparisons.
- The model form only offers providers from the catalog; it warns when the selected provider is inactive.
- Empty, loading, error and disconnected states follow [frontend.md](../frontend.md) §7.

## 5. Invariants

- Provider names are unique after trimming and ignoring case.
- `base_url` is an absolute URL and HTTPS outside the documented local exception.
- `api_key_env` is only a name; no credential value is stored, returned, logged or put in a fixture.
- `(provider_id, external_model_id)` is unique; `external_model_id` is stored exactly as entered after trimming.
- A model is selectable only when both it and its provider are active.
- Deactivation preserves the row and any future history; there is no hard delete.
- The public catalog never exposes inactive records.

## 6. Required test scenarios

**Domain** (`tests/contexts/arena/catalog/domain/*.test.ts`):

- `ProviderName`, `ProviderBaseUrl` and `ProviderApiKeyEnv` accept valid values and reject invalid ones.
- Names differing only in case or surrounding spaces are the same name.
- `ProviderBaseUrl` rejects relative URLs and plain `http` outside localhost.
- `Model` rejects an empty display name or external model ID.

**Application** (`tests/contexts/arena/catalog/application/**/*.test.ts`):

- `ProviderCreator` and `ModelCreator` reject duplicates using the mocked port from `__mocks__/`.
- `ProviderUpdater` and `ModelUpdater` preserve immutable fields not present in the input.
- Deactivation is idempotent.
- `CatalogFinder` excludes inactive models and models of inactive providers.

**Persistence** (`tests/contexts/arena/catalog/infrastructure/persistence/sqlite/*.integration.test.ts`):

- Migration `0002` applies after `0001` and records both.
- Unique `(provider_id, external_model_id)` rejects a duplicate.
- Foreign key rejects a model for a missing provider and blocks deleting a referenced provider.
- `active` and the protocol check reject invalid values.

**HTTP** (`tests/http/admin-catalog.e2e.test.ts`):

- Create, update and deactivate provider and model return the documented status codes and bodies.
- Duplicate name and duplicate external model ID return `409`.
- `credentialConfigured` reflects a sentinel environment variable without echoing its value.
- `GET /api/catalog` excludes inactive records.

**UI** (`tests/.../*.test.ts` and manual browser checks):

- Forms never ask for an API-key value.
- Server validation errors render next to their fields and values are preserved.
- Deactivation asks for confirmation and is keyboard operable.

## 7. Definition of done

- The operator creates, edits and deactivates providers and models against a real SQLite file.
- `/api/catalog` returns only active models of active providers.
- No response, log or fixture contains an environment-variable value.
- Typecheck, unit, integration and end-to-end suites pass with reported output.
- No test calls a provider.

## 8. Risks and open decisions

- Whether the local `http` exception is a configuration flag or a hard-coded localhost check; this spec assumes localhost-only.
- Whether `ProviderName` needs a maximum length or the UI alone should bound it.
- Whether the admin list should paginate; the MVP targets a small catalog and this spec assumes a full list.
- `hasApplicablePrice` is a constant `false` until slice 002; confirm the response shape does not change when it becomes a real value.
