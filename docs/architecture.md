# Architecture

## 1. Scope and status

This document records the runtime, stack, module boundaries and deployment decisions for the MVP. It separates facts verified against primary sources (checked on 2026-12-01) from assumptions and unresolved items. It is a specification, not an instruction to generate application code, migrations or schemas.

Product behavior is defined in [requirements.md](requirements.md). Persistence details live in [persistence.md](persistence.md), provider protocol details in [providers.md](providers.md).

## 2. Decision summary

| Area | Decision | Origin |
| --- | --- | --- |
| Runtime | Node.js 24 LTS, ESM, TypeScript strict mode | Mandatory |
| Web framework | Astro 7 (`output: 'server'`) with `@astrojs/node` 11 in `standalone` mode | Researched |
| Interactive UI | React 19 islands through `@astrojs/react` 7 | Decided |
| Input validation | Zod 4 schemas at HTTP boundaries and admin forms | Decided |
| Database | SQLite file through Kysely 0.29 and `better-sqlite3` 13 | Decided |
| Migrations | Kysely `Migrator` driven by `kysely-ctl` (runtime dependency); server verifies none are pending at boot | Decided |
| Decimal arithmetic | `decimal.js-light` for prices and costs | Pricing spec |
| Architecture style | Light DDD: bounded contexts split into `domain`/`application`/`infrastructure`, plus a minimal shared kernel | Decided |
| Bounded contexts | `catalog`, `pricing`, `benchmarking`, `analytics` | Decided |
| Context integration | In-process application ports and shared IDs; a context never reads another context's tables or internals | Decided |
| Domain events | In-process `EventEmitter` bus, published after commit, at-most-once, no replay, no outbox. Derived read models reconcile at startup. | Decided |
| Tests | Vitest 5 | Mandatory |
| Deployment | One container, Docker Compose, persistent SQLite volume | Mandatory |
| Code comments | No comments in `src/**` TypeScript; only for genuinely tricky processes | Decided 2026-12-02 |

Deliberately absent: a separate backend framework (Express/Fastify), an ORM/query DSL other than Kysely, Redis, a job queue, a worker fleet, CDN/proxy requirements, authentication and multi-tenancy, command/query buses, a generic repository, a DI container, an event store, an outbox and a CQRS write model.

### Code-comment policy (decided 2026-12-02)

Application TypeScript under `src/**` carries **no comments**. Well-applied SOLID principles, small intentional names and the composition structure must carry the context that comments would otherwise duplicate; documentation lives in `docs/`, not in the code. The only exception is a comment explaining a genuinely tricky process that a reader could otherwise not reconstruct (subtle SQLite behavior, concurrency or ordering hazards). Style, intent and design decisions belong in names, types and this documentation; do not re-add narrative or reference comments.

## 3. Verified research (2026-12-01)

- **Node.js 24 LTS (Krypton)**: LTS since 2025-10-28, maintenance since 2026-10-20, end of life 2028-04-30 ([Node.js release schedule](https://github.com/nodejs/Release)).
- **Astro 7.4.13** declares `node >=22.23.4`; **`@astrojs/node` 11.1.14** requires `astro ^7.2.1`. The adapter supports `mode: 'standalone'` and builds `dist/server/entry.mjs`, overridable at runtime with `HOST` and `PORT`. It does not load environment variables; a self-hosted deployment must provide them ([Astro Node adapter docs](https://docs.astro.build/en/guides/integrations-guide/node/)).
- **`@astrojs/react` 7.1.9** supports React 17, 18 and 19 as peer dependencies; Astro requires an explicit integration for React islands ([Astro React integration](https://docs.astro.build/en/guides/integrations-guide/react/)).
- **Vitest 5.1.2** declares `node ^22.12.0 || ^24.0.0 || >=26.0.0` ([Vitest package](https://www.npmjs.com/package/vitest)).
- **Kysely 0.29.9** `SqliteDialect` is documented as using `better-sqlite3`, accepts a `database` instance or factory, and exposes `onCreateConnection`. Its `Migrator` provides `migrateToLatest`, `migrateUp`, `migrateDown`, `migrateTo` and a `FileMigrationProvider`; default migration tables are `kysely_migration` and `kysely_migration_lock` ([Kysely SqliteDialect](https://kysely-org.github.io/kysely-apidoc/classes/SqliteDialect.html), [Migrator](https://kysely-org.github.io/kysely-apidoc/classes/migration.Migrator.html)).
- **`kysely-ctl` 0.22.0** is the official Kysely CLI: it requires a `kysely.config.ts`, supports TypeScript migrations and seeds (it loads them through `jiti`), and provides `migrate`, `seed` and `sql` commands with the same default table names ([kysely-ctl](https://github.com/kysely-org/kysely-ctl)).
- **`better-sqlite3` 13.2.0** declares `node >=22` and publishes prebuilt binaries for `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64` and Linux musl variants ([npm package](https://www.npmjs.com/package/better-sqlite3)).
- **Zod 4** is the schema library shipped as a direct dependency of Astro 7, so the project uses the same major instead of adding a second validation stack ([Astro package](https://www.npmjs.com/package/astro)).

Assumptions, not verified facts:

- The project will start on the current stable TypeScript release with `strict` enabled; no dependency will rely on Node's native TypeScript stripping at runtime.
- `npm` is the package manager. A different lockfile strategy would be an explicit change.
- The deployment target has a prebuilt `better-sqlite3` binary; otherwise the image build needs a C++ toolchain.
- `kysely-ctl` works with a `better-sqlite3` dialect config on Node 24; confirmed indirectly by its own test dependencies, to be exercised by the first migration.

## 4. Process model

The MVP is a single long-lived Node process that serves server-rendered pages, the JSON API, SSE streams and the in-process benchmark scheduler. This matches NFR-03: no horizontal scaling, distributed workers or external queue.

- Astro `standalone` mode serves both pages and `dist/client` assets; no reverse proxy is required for the initial local/private deployment.
- The scheduler is in-process. It owns dispatch concurrency, per-attempt timers and graceful cancellation. Benchmarks are persisted before dispatch, so a process restart never loses accepted work.
- Live progress is projected from domain events: the aggregate records the event, the application layer publishes it **after** the transaction commits, and the SSE broker forwards it to subscribers of that benchmark ID. The persisted database state is authoritative; a reconnect receives a fresh snapshot.
- The event bus is an in-process adapter over Node's `EventEmitter`. Delivery is at-most-once, never persisted and never replayed; there is no outbox. A subscriber that needs durable state persists its own copy and reconciles from the database; an event is never the sole source of truth.
- `analytics` is an event-driven read model. It projects terminal benchmark samples into its own `analytics_samples` table from `BenchmarkResultCompletedDomainEvent`, and reconciles missing samples at startup through a `benchmarking` application use case. The projection is derived and rebuildable; benchmark history remains the authority.
- A failing subscriber is logged and isolated: it never fails the use case that published the event, and a slow browser never blocks a benchmark write. The broker registers one listener per event type, not one per connected client.
- On `SIGTERM`/`SIGINT`: stop accepting work, stop scheduling new attempts, abort active provider requests, flush terminal state, then close the database. Anything still non-terminal is reconciled on the next start (see [persistence.md](persistence.md)).

SSE and provider streaming keep the event loop busy; every database write must be short and must not happen inside a loop over stream chunks. Partial text checkpoints are throttled and the final terminal write is atomic.

## 5. Module boundaries

Each bounded context follows the reference project's layering: `domain` owns the model, value objects, domain events and repository ports; `application` holds one use case per action; `infrastructure` holds SQLite and HTTP adapters. Delivery stays in Astro's own directories and is wired through a single composition root.

```text
src/
  pages/                  HTTP delivery: Astro pages and /api route handlers
  layouts/                Shared page shell
  components/             Astro and React components (presentation only)
  contexts/
    arena/
      shared/
        domain/           AggregateRoot, value objects, domain events, event bus port
        infrastructure/   Config, Kysely factory, in-memory event bus, JSON logger
      catalog/            Providers and models
        domain/           Provider, ProviderId, ProviderRepository, events, errors
        application/      create/, update/, deactivate/, find/, search/
        infrastructure/   persistence/sqlite/
      pricing/            Price versions and decimal cost calculation
        domain/ application/ infrastructure/
      benchmarking/       Benchmarks, results, scheduler, provider gateway, SSE broker
        domain/ application/ infrastructure/
      analytics/          Event-driven sample projection and aggregates
        domain/ application/ infrastructure/
  composition/            Wiring only: the single place that builds concrete implementations
migrations/               Kysely migration files
seeds/                    Idempotent, non-destructive seed files
tests/                    Vitest unit, contract, persistence, HTTP and acceptance suites
```

Conventions inside a context:

- One file per value object, domain event and domain error.
- One use case per action, grouped in a folder: `application/create/ProviderCreator.ts`, `find/`, `search/`, `update/`, `deactivate/`.
- Repository interfaces in `domain/`; implementations in `infrastructure/persistence/sqlite/`.
- Temporal and provider adapters in `infrastructure/` (`gateway/openai/`, `eventBus/`).

Dependency rules:

| Layer | May import | Must not import |
| --- | --- | --- |
| `domain` | `shared/domain` | Kysely, `fetch`, Astro, `application`, `infrastructure` |
| `application` | own `domain`, another context's `application`, `shared/domain` | `infrastructure`, `pages` |
| `infrastructure` | own `domain`/`application` ports, `shared/infrastructure` | `pages`, another context's `infrastructure` |
| `pages` | `composition` and application use cases | repositories, `infrastructure`, `domain` internals |

Cross-context calls go through an `application` use case or a `shared` type. A context never reads another context's tables, aggregates or infrastructure. `benchmarking` resolves the applicable price through `pricing/application/find/ApplicablePriceFinder`; `catalog` knows nothing about prices, benchmarks or cost. `analytics` receives samples from a `benchmarking` application use case and never queries benchmark tables directly.

`composition/container.ts` is the only module that imports concrete infrastructure. Tests build the same container against a temporary database or replace one port with a fake.

Route handlers and page frontmatter validate with Zod, call exactly one use case and map domain errors to the envelope in [api.md](api.md). They never contain benchmark, pricing or SQL logic.

The scaffolding keeps this shape without pre-creating empty layers: a folder appears with its first real file, and a `shared` entry is promoted only when a second context needs it.

## 6. Request and execution flow

1. `POST /api/benchmarks` validates the payload, loads active models with active providers, resolves the applicable price version per model at `started_at`, and builds immutable snapshots.
2. The service inserts the benchmark and all `pending` results in one transaction, then returns `202` with the persisted snapshot.
3. The scheduler dispatches attempts up to the concurrency bound. Each attempt takes `t0` immediately before `fetch` and streams the provider response.
4. Content and metrics are persisted at throttled checkpoints; each committed change increments the result revision, then publishes the matching domain event.
5. A terminal write stores final status, text, timings, usage and cost and recomputes the aggregate benchmark status in one transaction. Only after that commit does the application publish the completion event, which the SSE broker projects and the analytics projection consumes.
6. A browser disconnect only removes an SSE subscriber; provider attempts continue.

Failure isolation is per attempt. The benchmark promise never rejects because one model failed.

## 7. Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_PATH` | `./data/llm-arena.sqlite` (local), `/data/llm-arena.sqlite` (container) | SQLite file location. |
| `HOST` | `127.0.0.1` local, `0.0.0.0` container | Astro standalone bind address. |
| `PORT` | `4321` | HTTP port. |
| `DISPATCH_CONCURRENCY` | `4` | Maximum simultaneous provider attempts. |
| `SSE_HEARTBEAT_MS` | `15000` | Keepalive interval for benchmark event streams. |
| `REQUEST_TIMEOUT_MS` | `120000` | Per-attempt provider timeout. |
| `PROMPT_MAX_CHARS` | `32000` | Server-side prompt bound documented in the API. |
| `LOG_LEVEL` | `info` | Structured log verbosity. |

Provider credentials are never configuration values here: the database stores only the name of an environment variable per provider. The environment is read on the server at dispatch time. Values are never serialized, logged or returned.

## 8. Database access and migrations

- One Kysely instance is created at startup with `SqliteDialect` and a single `better-sqlite3` connection.
- The connection applies `foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000` and `synchronous = NORMAL`, then verifies them at boot. These pragmas are per connection and must not be assumed to persist.
- Migrations are ordered TypeScript files executed by the Kysely `Migrator` through `kysely-ctl`, which is a runtime dependency because applying migrations is an operational step of the deployed container. The same CLI is used locally for `migrate:make`, `migrate:latest`, `seed:run` and ad-hoc SQL.
- The container entrypoint runs `kysely migrate:latest` and then starts the server. The runtime image includes `kysely.config.ts`, `migrations/`, `seeds/` and production dependencies.
- The server never creates schema at request time. It verifies that no migration is pending and refuses benchmark or catalog traffic when the database is unreachable or out of date; `/api/health` reports the condition without exposing internals.
- Startup recovery runs after the entrypoint migration and before the server accepts requests. The analytics projection reconciles immediately after recovery, then the server begins serving.
- Tests create a real temporary database file per suite and apply the same migrations through the Kysely `Migrator`. No test substitutes a hand-written schema.

Schema, transaction and seed rules are specified in [persistence.md](persistence.md).

## 9. Deployment

- Multi-stage Dockerfile on `node:24-bookworm-slim` (glibc, matching published `better-sqlite3` prebuilds).
- Build stage: `npm ci`, `npm run build` (`astro build`). Runtime stage: production dependencies (including `kysely-ctl`), `kysely.config.ts`, `migrations/` and `seeds/`, a non-root user and an entrypoint that runs `kysely migrate:latest` before `node ./dist/server/entry.mjs`.
- `docker-compose.yml` runs one service with `env_file`, a named volume mounted at `/data`, `restart: unless-stopped` and a health check against `/api/health`.
- `DATABASE_PATH` points inside the volume; the SQLite file, WAL and SHM files stay on the same filesystem. Network filesystems are not supported.
- Secrets are injected as environment variables through the operator's shell or an untracked env file. They never appear in the image, Compose file or repository.

## 10. Observability and security

- Logs are structured JSON on stdout with request ID, route, duration, status and safe error category. Prompts, response text, authorization headers, environment values and raw provider bodies are not logged by default.
- `/api/health` performs a cheap database query and reports migration state; it never calls a provider.
- The only outbound traffic is to configured provider base URLs. Redirects are not followed automatically for provider requests.
- The API is same-origin and trusted-local. No CORS, no authentication and no public exposure are added in the MVP.

## 11. Open questions

- Backup automation and retention policy for the SQLite volume.
- Whether an SSE-aware reverse proxy is required if the operator exposes the app beyond a trusted machine.
- Node 24 is in maintenance LTS since 2026-10-20; the upgrade path to the next LTS is a future decision, not a Phase 0 change.
- TypeScript, package manager and exact dependency versions are pinned when the implementation plan is created.
