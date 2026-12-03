# HTTP API Specification

## 1. Conventions

The Astro server exposes a same-origin HTTP API for the frontend. It also acts as the trust boundary between the browser and providers.

- Request and response bodies use JSON with `camelCase` properties unless an endpoint specifies SSE.
- IDs and token counts are serialized as strings. Token counts may use safe numeric JSON values if the implementation enforces the safe-integer bound; decimal costs and prices always use strings.
- Timestamps are UTC ISO 8601 strings. Durations are integer milliseconds; rates are numbers of tokens per second.
- Unknown measurements are `null`, never `0`. Cost objects include availability/reason. A provider-reported cost, when present, is a separate `{ amount, unit }` object and is never merged with the estimated cost.
- Success responses use the most appropriate 200, 201 or 202 status. Validation failures do not start external work.
- The initial API is same-origin and trusted-local; no authentication or CORS exposure is enabled.

## 2. Error envelope

All non-2xx JSON endpoints return:

| Field | Meaning |
| --- | --- |
| `error.code` | Stable machine-readable code, such as `VALIDATION_ERROR`, `NOT_FOUND` or `CONFLICT`. |
| `error.message` | Safe operator-facing summary. |
| `error.fields` | Optional field-keyed validation messages. |
| `error.requestId` | Application request ID for correlating safe server logs. |

Status conventions:

- `400`: malformed JSON or syntactically invalid input.
- `404`: resource does not exist.
- `409`: uniqueness/state conflict.
- `422`: well-formed input that violates domain rules.
- `500`: unexpected server failure without sensitive internals. Outside local development the envelope is always `INTERNAL_ERROR` / `Unexpected server failure`.
- `503`: database or required local service unavailable.

Local development exception (`astro dev` only, `import.meta.env.DEV`): a `500` envelope also carries `error.detail` with the thrown error's name and message, and the same message is logged as JSON on the server console with the matching `requestId`. Production builds never include `detail`. The exception exists for local debugging only and never covers provider secrets or raw provider bodies.

Provider HTTP statuses are recorded on model results and do not become the status of the benchmark-start request once the benchmark has been accepted.

## 3. Public catalog

### `GET /api/catalog`

Returns active models whose providers are active, grouped or denormalized for the composer. Each item includes model ID, display name, external model ID, provider ID/name and whether an applicable price exists at the current instant.

No provider network call or credential-value disclosure is permitted. Inactive records appear only in administration endpoints.

## 4. Administration

### Providers

- `GET /api/admin/providers?includeInactive=true`
- `POST /api/admin/providers` — 201 on creation.
- `PATCH /api/admin/providers/:id`

Provider input:

| Field | Create | Update | Rules |
| --- | --- | --- | --- |
| `name` | Required | Optional | Trimmed, non-empty, case-insensitively unique. |
| `baseUrl` | Required | Optional | Absolute URL; HTTPS except explicit local development configuration. |
| `apiKeyEnv` | Required | Optional | Valid environment-variable identifier. |
| `sendSessionHeader` | Optional, default false | Optional | Boolean; sends a stable session identifier header with each attempt. |
| `active` | Optional, default true | Optional | Boolean. |

Responses include `credentialConfigured: boolean` and `sendSessionHeader: boolean`, calculated server-side without returning the environment value. `protocol` is returned as `openai_chat_completions`; it is not an arbitrary client-selectable adapter in the MVP.

### Models

- `GET /api/admin/models?providerId=&includeInactive=true`
- `POST /api/admin/models` — 201 on creation.
- `PATCH /api/admin/models/:id`

Model input contains `providerId`, `displayName`, `externalModelId` and optional `active`. `(providerId, externalModelId)` is unique. Deactivation succeeds without altering historical results.

### Prices

- `GET /api/admin/prices?modelId=`
- `POST /api/admin/prices` — 201 on creation.

Price input contains `modelId`, `inputUsdPerMillion`, `outputUsdPerMillion`, `effectiveFrom`, optional `sourceUrl` and optional `note`. Rates are decimal strings. Price versions are immutable: no PATCH or DELETE endpoint exists in the MVP.

Administration mutations return the complete updated resource. There are no hard-delete endpoints in the initial API.

## 5. Benchmarks

### `POST /api/benchmarks`

Starts a benchmark and returns `202 Accepted` after its initial state and all selected result rows have been committed.

Request:

| Field | Rules |
| --- | --- |
| `prompt` | Trimmed, non-empty string; bounded by `PROMPT_MAX_CHARS` (32,000 characters by default; see [architecture.md](architecture.md)). Original non-whitespace content is preserved. |
| `modelIds` | Non-empty array of unique existing model IDs. Every model and provider must be active at validation time. |

One model is valid as a baseline; two or more provide a comparison. There are no per-model generation parameters in this request. The server materializes common defaults.

The response is the full benchmark snapshot with pending results. Acceptance means persistence and scheduling succeeded, not that providers succeeded. Missing credentials/prices do not make this request fail globally: missing credentials fail only their affected attempts with `configuration`; missing prices produce unavailable costs.

### `GET /api/benchmarks`

Query parameters:

- `page` — 1-based, default 1.
- `pageSize` — default 20, maximum 100.
- `status` — optional aggregate benchmark status.
- Optional `from`/`to` UTC instants using the same inclusive/exclusive convention as analytics.

Returns `items`, `page`, `pageSize`, `totalItems` and `totalPages`. Items are summary snapshots ordered by `startedAt DESC, id DESC`.

### `GET /api/benchmarks/:id`

Returns the complete benchmark, common-settings snapshot and all model results. Results include historical provider/model/price snapshots, response text, status, measurements, token usage, cost state, optional `providerReportedCost: { amount, unit } | null` and safe error details.

### `GET /api/benchmarks/:id/events`

Server-sent events for live progress. This endpoint does not execute provider requests.

Event types:

- `benchmark.snapshot`: complete current persisted snapshot; always sent on connection.
- `result.updated`: changed result projection, including status, newly available text/metrics and a monotonically increasing result revision.
- `benchmark.updated`: aggregate status/revision change.
- `benchmark.completed`: final aggregate snapshot after all results are terminal and committed.
- `heartbeat`: comment/event keepalive without domain data.

Rules:

- Set SSE-appropriate content type, no buffering and no response caching.
- The server coordinates subscription and snapshot delivery so a transition cannot fall between them. Revisions let clients ignore stale/duplicate events.
- A reconnect receives a fresh snapshot; arbitrary historical SSE replay is not promised because persisted benchmark state is authoritative.
- Completion closes the stream cleanly. Heartbeats detect dead connections.
- Events never contain environment values, authorization headers or raw provider error bodies.

## 6. Analytics

### `GET /api/analytics/models`

Query parameters: optional `from`, `to`, `providerId` and `modelId`. `from` is inclusive and `to` exclusive; an inverted range returns 422.

Returns normalized filters plus model aggregates exactly as defined in [analytics.md](analytics.md): populations, reliability, mean/p50/p95 performance metrics, sample/missing counts, token totals and decimal cost totals. Provider-reported cost is not aggregated.

No live provider data is included.

## 7. Health

### `GET /api/health`

Returns application liveness and a database connectivity/migration-status check suitable for Docker health checks. It returns no environment values, catalog secrets or provider credentials and does not call external providers.

`200` response:

| Field | Meaning |
| --- | --- |
| `status` | `ok` only when the database is reachable and no migration is pending. |
| `version` | Application version string. |
| `database.connected` | Boolean. |
| `database.migrations` | `up_to_date` or `pending`. |
| `database.pendingCount` | Number of unapplied migrations. |
| `checkedAt` | UTC ISO 8601 instant of the check. |

`503` uses the standard error envelope with `DATABASE_UNAVAILABLE` when the database cannot be queried, or `MIGRATIONS_PENDING` when unapplied migrations remain. The response is `Cache-Control: no-store` and never contains a database path, SQL text or stack trace.

## 8. Concurrency and persistence requirements

- Benchmark creation and initial result creation are atomic.
- Each result has a revision incremented on every persisted update; clients use it for event ordering.
- Provider completion persists final result state and metrics before `benchmark.completed` is emitted.
- Database failures fail the affected operation safely and are not mislabeled as provider errors.
- Concurrent administration that deactivates a model after launch does not cancel or rewrite its existing benchmark.

## 9. Explicitly absent endpoints

The MVP has no provider proxy, API-key submission endpoint, automatic model discovery, automatic price import, benchmark retry endpoint, hard deletion or per-model generation-parameter endpoint. These omissions protect measurement semantics and keep the initial API bounded.
