# Persistence

## 1. Decision and scope

Persistence is a single SQLite database file accessed through Kysely and the `better-sqlite3` driver. The logical model is defined in [domain-model.md](domain-model.md); this document specifies its physical representation, transaction rules, migrations, seeds and recovery behavior.

No schema is created during Phase 0. Table and column names below are the agreed target so that implementation plans and tests share one contract.

## 2. Physical conventions

| Concern | Representation |
| --- | --- |
| Identifiers | `TEXT` opaque UUIDs generated server-side. Never exposed as sequential integers. |
| Wall-clock instants | `TEXT` ISO 8601 UTC with millisecond precision (`2026-12-01T10:00:00.000Z`). Lexical order equals chronological order. |
| Durations | `INTEGER` milliseconds. |
| Rates and money | `TEXT` canonical decimal strings. Never SQLite `REAL`, never JavaScript `Number` for arithmetic. |
| Booleans | `INTEGER` 0/1 with a `CHECK` constraint. |
| Enumerations | `TEXT` with a `CHECK` constraint listing the allowed values. |
| JSON snapshots | `TEXT` containing JSON, validated with Zod when read. Never queried by individual key. |
| Nullability | `NULL` means unknown, absent or not applicable. It never substitutes for zero. |

Monotonic durations are computed in memory and stored as integer milliseconds; they are not derived from stored wall-clock timestamps.

## 3. Tables

### 3.1 `providers`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | TEXT | Primary key. |
| `name` | TEXT | Required, unique case-insensitively after trimming. |
| `base_url` | TEXT | Required; absolute URL, HTTPS outside an explicit local-development exception. |
| `protocol` | TEXT | `CHECK (protocol = 'openai_chat_completions')`. |
| `api_key_env` | TEXT | Required; environment-variable identifier only, never a secret. |
| `send_session_header` | INTEGER | `NOT NULL DEFAULT 0`; when 1 the adapter sends `x-opencode-session`. |
| `active` | INTEGER | `NOT NULL DEFAULT 1`. |
| `created_at`, `updated_at` | TEXT | Required. |

Indexes: unique `name COLLATE NOCASE`; `(active)`.

### 3.2 `models`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | TEXT | Primary key. |
| `provider_id` | TEXT | `NOT NULL`, references `providers(id)` on delete `RESTRICT`. |
| `display_name` | TEXT | Required. |
| `external_model_id` | TEXT | Required. |
| `active` | INTEGER | `NOT NULL DEFAULT 1`. |
| `created_at`, `updated_at` | TEXT | Required. |

Indexes: unique `(provider_id, external_model_id)`; `(provider_id, active)`.

### 3.3 `model_prices`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | TEXT | Primary key. |
| `model_id` | TEXT | `NOT NULL`, references `models(id)` on delete `RESTRICT`. |
| `input_usd_per_million` | TEXT | Required non-negative canonical decimal string. |
| `output_usd_per_million` | TEXT | Required non-negative canonical decimal string. |
| `effective_from` | TEXT | Required UTC instant. |
| `source_url` | TEXT | Nullable. |
| `note` | TEXT | Nullable. |
| `created_at` | TEXT | Required. |

Index: `(model_id, effective_from DESC)`. Rows are immutable: there is no update or delete path in the API.

### 3.4 `benchmarks`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | TEXT | Primary key. |
| `prompt` | TEXT | Required, non-empty after trimming. |
| `common_settings_json` | TEXT | Required immutable snapshot of effective defaults. |
| `status` | TEXT | `CHECK` over the aggregate states: `running`, `succeeded`, `partial_failure`, `failed`, `interrupted`. |
| `started_at` | TEXT | Required; benchmark start instant used for price selection. |
| `finished_at` | TEXT | Nullable until every attempt is terminal. |
| `revision` | INTEGER | `NOT NULL DEFAULT 0`; incremented on every persisted change. |
| `created_at` | TEXT | Required. |

Indexes: `(started_at DESC)`; `(status, started_at DESC)`.

### 3.5 `benchmark_results`

| Column | Type | Rules |
| --- | --- | --- |
| `id` | TEXT | Primary key. |
| `benchmark_id` | TEXT | `NOT NULL`, references `benchmarks(id)` on delete `RESTRICT`. |
| `model_id` | TEXT | Nullable, references `models(id)` on delete `SET NULL`. |
| `provider_name_snapshot` | TEXT | Required. |
| `provider_protocol_snapshot` | TEXT | Required. |
| `model_display_name_snapshot` | TEXT | Required. |
| `external_model_id_snapshot` | TEXT | Required. |
| `price_id_snapshot` | TEXT | Nullable. |
| `input_rate_snapshot` | TEXT | Nullable decimal string. |
| `output_rate_snapshot` | TEXT | Nullable decimal string. |
| `status` | TEXT | `CHECK` over `pending`, `running`, `streaming`, `succeeded`, `failed`, `timed_out`, `interrupted`. |
| `response_text` | TEXT | Complete or partial text; nullable when nothing was received. |
| `error_category` | TEXT | Nullable; `CHECK` over the categories in [domain-model.md](domain-model.md). |
| `error_message` | TEXT | Nullable, sanitized. |
| `provider_http_status` | INTEGER | Nullable. |
| `provider_request_id` | TEXT | Nullable. |
| `ttft_ms` | INTEGER | Nullable. |
| `total_ms` | INTEGER | Nullable; successful response time or terminal elapsed time for failures. |
| `generation_tps` | TEXT | Nullable decimal string; only for successful results with valid usage and interval. |
| `input_tokens` | INTEGER | Nullable. |
| `output_tokens` | INTEGER | Nullable. |
| `usage_source` | TEXT | `provider_reported` or `none`. |
| `estimated_cost_usd` | TEXT | Nullable canonical decimal string. |
| `cost_state` | TEXT | `calculated` or `unavailable`. |
| `cost_unavailable_reason` | TEXT | Nullable; `missing_price`, `missing_usage` or `no_usage`. |
| `provider_cost` | TEXT | Nullable canonical decimal string reported by the provider. |
| `provider_cost_unit` | TEXT | Nullable; `usd` or `credits`, only when `provider_cost` is present. |
| `started_at`, `finished_at` | TEXT | Nullable wall-clock dispatch and terminal instants. |
| `revision` | INTEGER | `NOT NULL DEFAULT 0`; incremented on every persisted update. |
| `created_at`, `updated_at` | TEXT | Required. |

Indexes: unique `(benchmark_id, model_id)`; `(benchmark_id)`; `(model_id)`; `(status)`.

Snapshot columns are written once, before dispatch, and never updated. `model_id` and `price_id_snapshot` are organizational references only; historical meaning comes from the snapshot columns. No base URL, header or credential is snapshotted.

### 3.6 `analytics_samples`

A derived, read-only projection owned by `analytics`. One row per terminal `benchmark_results` record. It is never the authority for benchmark state and is never written by `benchmarking`.

| Column | Type | Rules |
| --- | --- | --- |
| `result_id` | TEXT | Primary key; the originating result ID. |
| `benchmark_id` | TEXT | Required. |
| `benchmark_started_at` | TEXT | Required UTC instant used by analytics date filters. |
| `model_id` | TEXT | Nullable; copied organizational reference. |
| `provider_id` | TEXT | Nullable; copied organizational reference used by the provider filter. |
| `provider_name_snapshot` | TEXT | Required. |
| `model_display_name_snapshot` | TEXT | Required. |
| `status` | TEXT | `CHECK` over terminal states: `succeeded`, `failed`, `timed_out`, `interrupted`. |
| `error_category` | TEXT | Nullable; same categories as [domain-model.md](domain-model.md). |
| `ttft_ms` | INTEGER | Nullable. |
| `total_ms` | INTEGER | Nullable. |
| `generation_tps` | TEXT | Nullable decimal string. |
| `input_tokens` | INTEGER | Nullable. |
| `output_tokens` | INTEGER | Nullable. |
| `estimated_cost_usd` | TEXT | Nullable canonical decimal string. |
| `cost_state` | TEXT | `calculated` or `unavailable`. |
| `source_revision` | INTEGER | Revision of the result when projected; used to ignore stale writes. |
| `projected_at` | TEXT | Required UTC instant of the last projection write. |

Indexes: `(benchmark_started_at DESC)`; `(model_id, benchmark_started_at)`; `(provider_id, benchmark_started_at)`; `(status)`.

Rows are written by an upsert guarded by `source_revision` (a lower or equal revision is ignored). Deleting a row is only allowed as part of an explicit rebuild; no operator-facing deletion exists. Provider-reported cost is deliberately not projected because it is never aggregated.

### 3.7 Kysely migration tables

`kysely_migration` and `kysely_migration_lock` are owned by the Kysely migrator. They are documented but not modified by application code or seeds. Renaming them would break the migration contract and is not allowed.

## 4. Integrity and transaction rules

1. Foreign keys are enforced on every connection. There is no hard delete in the initial API, so `RESTRICT` prevents accidental history loss.
2. Creating a benchmark and all of its `pending` results happens in one transaction. A partially created benchmark is never visible.
3. Each result terminal write updates the result, increments its revision, recomputes the benchmark aggregate and increments the benchmark revision in the same transaction.
4. Duplicate terminal updates are idempotent: a result already in a terminal state is not moved again, and no second revision is emitted.
5. SSE publication happens only after a successful commit. If the commit fails, no live event is emitted and the attempt fails safely.
6. Benchmarks are never mutated after completion except by explicit future migrations, and migrations must not rewrite benchmark history.
7. Decimal strings are validated on read and write. Corrupt or legacy values are surfaced as unavailable rather than silently coerced.
8. `common_settings_json` is validated against the current schema on read; unknown future keys are ignored, missing required keys make the snapshot invalid and are reported as a data error, not as a zero default.
9. Provider-reported cost is auxiliary: it is stored with its original unit, never converted, never substituted for `estimated_cost_usd` and never included in aggregates.

SQLite has a single writer. With `better-sqlite3` the application serializes synchronous writes in one process. Long transactions must not span provider streaming or network awaits; checkpoint writes are short and independent.

## 5. Connection setup

The database is opened once. On connection creation, and verified at startup:

```text
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
```

- WAL allows concurrent readers while a result is being written.
- The `.sqlite`, `.sqlite-wal` and `.sqlite-shm` files must share one filesystem. Network filesystems are unsupported.
- On graceful shutdown the database is closed after active attempts are aborted; an explicit WAL checkpoint is optional and must not block termination indefinitely.
- Tests assert the effective pragma values; they do not assume SQLite defaults.

## 6. Migrations

- One ordered TypeScript migration per schema change, created with `kysely migrate:make`.
- Migration names sort chronologically; unordered application is disabled so a missing earlier migration fails loudly.
- Each migration's `up` runs in a transaction. An `up` that cannot be transactional must be split into smaller migrations.
- Applied migrations are never edited. Corrections are new migrations.
- `down` exists for local development only. Production rollback is a forward-fix migration; no automated down migration runs in deployment.
- Seeds and migrations are separate: a migration never inserts demo catalog rows.
- Deployment order: apply migrations, verify none are pending, run startup recovery, then start serving.

## 7. Seeds

Seeds are optional, explicit and repeatable. The application starts correctly with an empty catalog.

- Seed files live in `seeds/` and are executed explicitly with `kysely seed:run`; the deployed container includes the CLI, so seeding is an operator action, never a startup side effect.
- Every seed row uses a fixed, documented UUID so repeated runs collide on the primary key instead of duplicating rows.
- Inserts use `ON CONFLICT DO NOTHING` (or an equivalent read-then-insert transaction). Seeds never update or overwrite operator edits, including names, activation state and prices.
- Seeds never call providers, never read credentials and never insert benchmark history.
- Deleting or renaming a seed record in a later seed file is forbidden; new seed data is additive.
- At least one seed provides the provider rows documented in [providers.md](providers.md) without any key value.

## 8. Startup recovery

After migrations and before accepting requests, one transaction:

1. Finds results still in `pending`, `running` or `streaming`.
2. Sets them to `interrupted` with `error_category = 'interrupted'`, a `finished_at` and `revision = revision + 1`, preserving text, timings and usage already stored.
3. Recomputes the aggregate status and revision of each affected benchmark.
4. Commits once. Running recovery again is a no-op.

Recovery never replays provider requests, never retries and never invents missing metrics. Requests queued but never dispatched also become `interrupted`.

## 9. Analytics access

Analytics reads only the `analytics_samples` projection. Filters apply to `benchmark_started_at` (inclusive `from`, exclusive `to`) and to the projected `model_id`, then group by model. Queries select only the metric columns needed; percentile computation happens in application code with the exact algorithm in [analytics.md](analytics.md).

The projection is updated from `BenchmarkResultCompletedDomainEvent` after the terminal commit, and reconciled idempotently at startup through a `benchmarking` application use case that returns terminal samples. Reconciliation never reads provider secrets, never replays requests and never rewrites benchmark history.

Unavailable values are excluded from each aggregate and counted separately. Aggregation never coerces `NULL` to `0`. Provider-reported cost is never aggregated; it is returned per result with its unit.

## 10. Backup and retention

- There is no automatic retention or deletion in the MVP.
- A consistent backup copies the database after a WAL checkpoint or uses SQLite's backup mechanism; copying only the main file while WAL is active is not a valid backup.
- The volume is the durable artifact. Resetting it destroys all history and is an explicit operator action, never a startup behavior.

## 11. Test implications

Persistence tests run migrations against a real temporary database file and cover at least:

- Clean migration and repeated `migrate:latest`.
- Upgrade from a supported prior schema fixture without data loss.
- Foreign keys, uniqueness and `CHECK` constraints.
- Atomic benchmark creation and terminal aggregate updates.
- Revision monotonicity and idempotent terminal writes.
- Seeds run twice without duplicates or overwriting operator edits.
- Deactivation preserving history.
- Startup recovery from every non-terminal state.
- Provider-reported cost stored with its unit, missing or malformed cost stored as null, and no effect on aggregates.
- Analytics projection updated by a terminal event, ignoring stale revisions, and rebuilt at startup without duplicates.
- Reopen after close, WAL behavior and analytics results matching the reference calculations.

## 12. Open questions

- Whether long-term retention or archival is needed for very large histories.
- Whether `model_id` should stay nullable after hard deletes remain disabled; the snapshot columns already make history independent.
