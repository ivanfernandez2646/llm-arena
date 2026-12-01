# Spec 002 — Price Versions

## 1. Goal and visible outcome

The operator can attach immutable, versioned USD prices to a model from `/admin`, choose the exact effective-from instant, and see which models currently have no applicable price.

After this slice the catalog reports a real `hasApplicablePrice`, and the price-selection rule is available to the future benchmark slice. No benchmark exists yet and no cost is calculated for a request.

## 2. In scope / out of scope

In scope:

- Migration `0003_create_model_prices`.
- `pricing` domain: `PriceVersion` aggregate, value objects, errors and `PriceVersionRepository` port.
- Application use cases to create and find price versions, including exact selection at an instant.
- `GET /api/admin/prices` and `POST /api/admin/prices`.
- Real `hasApplicablePrice` in `GET /api/catalog`.
- `/admin` price section with a list and a creation form.
- Unit, integration and end-to-end tests.

Out of scope:

- Estimated-cost calculation for a benchmark result; `CostCalculator` and cost snapshots arrive with slice 003.
- Editing or deleting a price version. There is no PATCH or DELETE.
- Currency conversion, context tiers, cached or reasoning tokens, request fees and provider-reported cost.
- Automatic price synchronization.
- Analytics aggregation.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [pricing.md](../pricing.md) | §2 initial price model, §3 selection and snapshots, §5 availability, §8 administration validation |
| [domain-model.md](../domain-model.md) | §2.3 ModelPrice, §4 invariants 8 and 9 |
| [persistence.md](../persistence.md) | §2 conventions, §3.3 `model_prices`, §4 transactions, §6 migrations, §7 seeds |
| [api.md](../api.md) | §1 conventions, §2 error envelope, §3 public catalog, §4 prices |
| [frontend.md](../frontend.md) | §6 administration, prices, §7 shared states, §8 accessibility |
| [requirements.md](../requirements.md) | REQ-CAT-06, REQ-CAT-07, REQ-CAT-08 |
| [architecture.md](../architecture.md) | §5 module boundaries, §7 configuration |
| [testing.md](../testing.md) | §2 layers, §4 pricing, §6 persistence, §7 API and UI |

## 4. Contract

### 4.1 Migration `0003_create_model_prices`

Creates `model_prices` exactly as specified in [persistence.md](../persistence.md) §3.3:

| Column | Type and constraints |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `model_id` | `TEXT NOT NULL REFERENCES models(id) ON DELETE RESTRICT` |
| `input_usd_per_million` | `TEXT NOT NULL`, non-negative canonical decimal string |
| `output_usd_per_million` | `TEXT NOT NULL`, non-negative canonical decimal string |
| `effective_from` | `TEXT NOT NULL`, UTC instant |
| `source_url` | `TEXT`, nullable |
| `note` | `TEXT`, nullable |
| `created_at` | `TEXT NOT NULL` |

Index: `(model_id, effective_from DESC)`.

There is no `updated_at`: rows are immutable. `down` drops the table for local development only.

### 4.2 Domain

`contexts/arena/pricing/domain/`:

| File | Responsibility |
| --- | --- |
| `PriceVersion.ts` | Immutable aggregate. `create`, `fromPrimitives`, `toPrimitives`. |
| `PriceVersionId.ts` | UUID value object. |
| `PriceRate.ts` | Non-negative canonical decimal string, validated with `decimal.js-light`. |
| `PriceEffectiveFrom.ts` | UTC ISO 8601 instant with milliseconds; normalizes an explicit offset to UTC. |
| `PriceVersionRepository.ts` | Port: `save`, `findApplicable(modelId, at)`, `searchByModel(modelId)`. |
| `InvalidPriceRate.ts`, `InvalidPriceEffectiveFrom.ts` | Validation errors. |

Decimal rules:

- Accepted input matches `^(0|[1-9][0-9]*)(\.[0-9]+)?$` after trimming.
- Exponent notation, signs, `NaN`, `Infinity`, empty strings and leading zeros are rejected.
- Canonical form removes trailing fractional zeros and the trailing point; zero is `0`. `1.50` and `1.5` are the same stored value.
- The API accepts at most 18 fractional digits; the exact bound is an input validation rule, not a storage limit.
- Arithmetic and validation never pass a price through JavaScript `Number`.

`PriceVersion` rules:

- Both input and output rates are required; a genuinely free dimension is entered as `0`.
- `effective_from` may be in the future. The version is simply not selected before that instant.
- A new version never mutates or supersedes an existing row.
- `PriceVersionId` is generated server-side.

### 4.3 Selection

`findApplicable(modelId, at)` returns the version with the latest `effective_from` not later than `at`, or `null`.

- A version dated after `at` is never applied retroactively.
- Deterministic tie-break when two versions share `effective_from`: latest `created_at`, then highest `id` lexicographically.
- `ApplicablePriceFinder.execute({ modelId, at })` exposes the rule to other contexts and to `hasApplicablePrice`.
- "Current instant" for the catalog is resolved once per request from the shared `Clock`; it is not read per model.

### 4.4 Application

`contexts/arena/pricing/application/`:

```text
create/PriceVersionCreator.ts     find/ApplicablePriceFinder.ts
find/PriceVersionsFinder.ts
```

- `PriceVersionCreator` validates the model exists through `catalog/application/find/ModelFinder`, validates both rates and the effective instant, then saves. A missing model returns `ModelNotFound` and the HTTP layer maps it to `404`.
- `PriceVersionsFinder` lists versions for one model, newest `effective_from` first, with the same tie-break.
- `ApplicablePriceFinder` is pure with respect to the clock: the caller passes `at`.
- No use case publishes a domain event in this slice.
- `catalog/application/find/CatalogFinder` gains an `ApplicablePriceFinder` dependency and sets `hasApplicablePrice` per model at the request instant. This is an allowed application-to-application cross-context call; `catalog` never imports `pricing` infrastructure.

### 4.5 HTTP contract

Implements [api.md](../api.md) §4 without adding fields:

| Endpoint | Behavior |
| --- | --- |
| `GET /api/admin/prices?modelId=` | Versions for one model, newest applicable first. `modelId` is required in this slice. |
| `POST /api/admin/prices` | `201` with the created version. |
| `GET /api/catalog` | Each item now carries the real `hasApplicablePrice` at the request instant. |

Input:

| Field | Rules |
| --- | --- |
| `modelId` | Required; existing model UUID. |
| `inputUsdPerMillion` | Required canonical decimal string. |
| `outputUsdPerMillion` | Required canonical decimal string. |
| `effectiveFrom` | Required ISO 8601 instant with explicit timezone; normalized to UTC. |
| `sourceUrl` | Optional absolute `http`/`https` URL. |
| `note` | Optional trimmed string, maximum 500 characters. |

Errors:

- `400` for malformed JSON or a syntactically invalid decimal/instant.
- `404` when `modelId` does not exist.
- `422` for domain violations such as a negative rate or a missing rate.
- No `409`: multiple versions for the same model and instant are allowed and resolved by the documented tie-break.

`GET /api/catalog` must not perform one provider call per model and must not expose rates of models outside the catalog response shape defined in [api.md](../api.md) §3.

### 4.6 Administration UI

- `/admin` gains a prices section beside providers and models.
- The list groups or filters by model, shows input and output USD rates per one million tokens, effective date, creation time and optional source/note, newest applicable first.
- Models without any applicable price at the current instant are visibly listed so coverage can be corrected.
- The creation form uses a React island, preselects the model when opened from a model row, and keeps entered values after a validation error.
- The form labels every rate with model, currency (`USD`) and unit (per one million tokens). It never asks for a provider credential.
- Immutability is explained in the UI: a correction creates a new version; there is no edit or delete action.
- Empty, loading, error and disconnected states follow [frontend.md](../frontend.md) §7; tables remain usable on narrow screens per §8.

## 5. Invariants

- Prices are immutable: no update or delete path exists in the API or UI.
- Every version belongs to exactly one existing model and references it with `ON DELETE RESTRICT`.
- Both rates are required, finite, non-negative decimal strings and are never parsed through `Number`.
- `effective_from` is stored as UTC; the original offset is not preserved.
- Selection uses the latest version with `effective_from <= at`; future versions are not applied retroactively.
- A model with no applicable price stays benchmarkable with cost unavailable in later slices.
- Seeds never overwrite operator-entered prices; re-running a seed is a no-op.
- Missing prices never block catalog administration and never make a benchmark start fail globally.

## 6. Required test scenarios

**Domain** (`tests/contexts/arena/pricing/domain/*.test.ts`):

- `PriceRate` accepts `0`, `0.000001`, `12.5` and an 18-decimal rate; rejects `-1`, `1e-6`, `+1`, ` 1 `, `01`, empty and non-numeric values.
- `1.50` and `1.5` canonicalize to the same stored value.
- `PriceEffectiveFrom` normalizes `2026-12-01T10:00:00+01:00` to `2026-12-01T09:00:00.000Z` and rejects a missing timezone.
- `PriceVersion` rejects a missing rate and a negative rate.

**Application** (`tests/contexts/arena/pricing/application/**/*.test.ts`):

- `PriceVersionCreator` rejects a missing model through a `ModelFinder` fake and saves a valid version once.
- `ApplicablePriceFinder` selects the latest version at the exact boundary and returns `null` one millisecond before the first version.
- A future version is ignored at an earlier instant and selected at its own instant.
- Two versions with the same `effective_from` resolve by `created_at` and then `id`.
- `PriceVersionsFinder` orders newest first.
- `CatalogFinder` marks a model with a price as `hasApplicablePrice: true` and one without as `false`.

**Persistence** (`tests/contexts/arena/pricing/infrastructure/persistence/sqlite/*.integration.test.ts`):

- Migration `0003` applies after `0001` and `0002` and records all three.
- A price for a missing model is rejected by the foreign key.
- Deleting a referenced model is blocked by `RESTRICT`.
- Rows survive close/reopen with their exact decimal strings.
- `findApplicable` uses the index and returns the expected row for a multi-version fixture.
- Running the catalog seed twice does not duplicate or overwrite a price entered by the operator.

**HTTP** (`tests/http/admin-prices.e2e.test.ts`):

- `POST /api/admin/prices` returns `201` and the complete resource.
- Invalid decimal, missing rate and missing timezone return `400` or `422` with field messages.
- An unknown `modelId` returns `404`.
- `GET /api/admin/prices?modelId=` returns newest first and requires `modelId`.
- `GET /api/catalog` flips `hasApplicablePrice` when a version becomes effective.
- No response contains a credential or environment value.

**UI** (extracted logic `.test.ts` plus manual checks):

- The form offers models without a price and never a credential field.
- Validation errors render next to the rate and effective-date fields and values are preserved.
- The list explains immutability and offers no edit/delete control.

## 7. Definition of done

- The operator creates price versions against a real SQLite file and sees them in `/admin`.
- `GET /api/catalog` reports `hasApplicablePrice` correctly at the boundary instant.
- No PATCH or DELETE route exists for prices.
- Decimal values round-trip exactly through API, database and UI.
- Typecheck, unit, integration and end-to-end suites pass with reported output.
- No test calls a provider or requires a credential.

## 8. Risks and open decisions

- Canonical decimal form is defined here; confirm that trimming insignificant zeros is acceptable for operator-entered rates.
- The 18-fractional-digit input bound is an assumption; arbitrary precision storage is not limited by it.
- Duplicate `effective_from` is resolved by a tie-break rather than a uniqueness constraint; confirm whether a conflict error is preferable.
- Future-dated versions are allowed. Confirm whether the UI must warn before creating one.
- `GET /api/admin/prices` requires `modelId` in this slice; a global unfiltered list may be added if the UI needs it.
- `hasApplicablePrice` is evaluated at the request instant; a catalog response cached across midnight could be stale until refetched.
