# Spec 000 — Walking Skeleton

## 1. Goal and visible outcome

After this slice the project is a deployable application: it builds, starts with a migrated SQLite database, serves an HTML page and a health endpoint, and runs in Docker Compose with a persistent volume.

The operator can run `docker compose up --build` and reach `/` and `/api/health`. Nothing about providers, models or benchmarks is usable yet; this slice proves the infrastructure and the HTTP → service → repository → database path.

## 2. In scope / out of scope

In scope:

- Node 24, TypeScript, npm and the Astro project skeleton.
- Astro server output with `@astrojs/node` in `standalone` mode.
- Kysely + `better-sqlite3` connection, pragmas and migration runner.
- First migration: the `providers` table from [persistence.md](../persistence.md) §3.1.
- `GET /api/health` and a temporary status page at `/`.
- Structured JSON logging and request IDs.
- Multi-stage Dockerfile, Docker Compose service, named volume and health check.
- Vitest suites for migrations, pragmas, the providers repository, health and the status page.

Out of scope:

- Any provider or model administration (`/admin`), any price, any benchmark.
- The real `/`, `/history`, `/analytics` pages; this slice creates the temporary status page and the shared layout only.
- SSE, the scheduler, provider HTTP calls and credentials.
- Seeds with demo rows. The seed pipeline is wired and runs an empty/neutral set.
- Authentication, CORS, reverse proxy, retention and backup automation.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [architecture.md](../architecture.md) | §2 decision summary, §4 process model, §5 module boundaries, §7 configuration, §8 database access and migrations, §9 deployment, §10 observability |
| [persistence.md](../persistence.md) | §2 physical conventions, §3.1 `providers`, §5 connection setup, §6 migrations, §7 seeds, §11 test implications |
| [testing.md](../testing.md) | §2 test layers, §3 deterministic boundaries, §6 persistence integration, §7 API tests, §9 quality gates |
| [api.md](../api.md) | §1 conventions, §2 error envelope, §7 health |
| [frontend.md](../frontend.md) | §2 navigation and pages, §7 shared UI states, §8 accessibility |
| [requirements.md](../requirements.md) | NFR-01, NFR-02, NFR-03, NFR-05, NFR-06, NFR-09 |
| [providers.md](../providers.md) | §5 catalog configuration (row shape created by this slice's table) |

## 4. Contract

### 4.1 Project skeleton

```text
package.json            npm scripts, engines.node ">=24 <25"
tsconfig.json           strict, noUncheckedIndexedAccess
astro.config.mjs        output: 'server', adapter: node({ mode: 'standalone' })
kysely.config.ts        dialect + migration/seed providers for kysely-ctl
vitest.config.ts        node environment, tests/**
.dockerignore
Dockerfile
docker-compose.yml
docker/entrypoint.sh
src/
  pages/index.astro                    temporary status page
  pages/404.astro                      not-found page
  pages/api/health.ts                  GET /api/health
  layouts/Layout.astro                 shared shell and navigation
  contexts/arena/
    shared/domain/
      AggregateRoot.ts
      Nullable.ts
      StringValueObject.ts
      RequiredStringValueObject.ts
      UuidValueObject.ts
      InvalidArgumentError.ts
    shared/infrastructure/
      config/Config.ts
      persistence/sqlite/KyselyFactory.ts
      logging/Logger.ts
    catalog/domain/
      Provider.ts
      ProviderId.ts
      ProviderRepository.ts
    catalog/application/find/ActiveProvidersFinder.ts
    catalog/infrastructure/persistence/sqlite/SqliteProviderRepository.ts
  composition/container.ts             builds config, db, repository and use cases
migrations/0001_create_providers.ts
seeds/                                 exists, contains no domain rows yet
tests/
```

Only layers with a consumer are created. `AggregateRoot` and the value-object bases exist because `Provider` and `ProviderId` use them. The `EventBus` port, `InMemoryAsyncEventBus`, `pricing` and `benchmarking` appear with their first real use (slices 2 and 3). The dependency rules in [architecture.md](../architecture.md) §5 apply from the first commit: `pages` → `composition`/`application` → `domain`; `infrastructure` implements ports and is imported only by `composition/`; no module imports `pages`.

`src/composition/container.ts` exposes `createContainer(deps)` for tests and a lazily initialised singleton for route handlers, so importing a page never opens the database at module load.

### 4.2 Configuration

Read once at startup, validated with Zod, and frozen:

| Variable | Required | Default | Rule |
| --- | --- | --- | --- |
| `DATABASE_PATH` | no | `./data/llm-arena.sqlite` | Non-empty; parent directory created if missing. |
| `HOST` | no | `127.0.0.1` | Overridden to `0.0.0.0` by Compose. |
| `PORT` | no | `4321` | Integer 1-65535. |
| `LOG_LEVEL` | no | `info` | `debug`, `info`, `warn`, `error`. |
| `APP_VERSION` | no | `package.json` version | Non-empty string. |

Invalid values abort startup with a single structured log line that names the variable and never prints the value. No provider credential is read in this slice.

### 4.3 Database

- One `better-sqlite3` connection through `SqliteDialect`, created once and shared.
- On connection creation: `foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL`.
- Startup verifies the effective values and fails loudly if they differ. `journal_mode` is read back because WAL may be refused by the filesystem.
- `DATABASE_PATH` parent directories are created before opening the file.
- The process closes the connection on `SIGTERM`/`SIGINT` after refusing new HTTP work.

### 4.4 Migration `0001_create_providers`

Creates `providers` exactly as specified in [persistence.md](../persistence.md) §3.1:

| Column | Type and constraints |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `name` | `TEXT NOT NULL`, non-empty after trim |
| `base_url` | `TEXT NOT NULL`, non-empty |
| `protocol` | `TEXT NOT NULL CHECK (protocol = 'openai_chat_completions')` |
| `api_key_env` | `TEXT NOT NULL`, non-empty |
| `send_session_header` | `INTEGER NOT NULL DEFAULT 0 CHECK (send_session_header IN (0,1))` |
| `active` | `INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

Indexes: unique `(name COLLATE NOCASE)` and `(active)`. The `down` migration drops the table and is used only in local development.

No other domain table is created in this slice. `models` and `model_prices` arrive with their slices, keeping every migration traceable to a visible outcome.

### 4.5 Providers read path

- `catalog/domain/Provider.ts` defines the `Provider` aggregate with `fromPrimitives`/`toPrimitives`; `ProviderId.ts` is its value object and `ProviderRepository.ts` the port with `findActive(): Promise<Provider[]>`.
- `catalog/application/find/ActiveProvidersFinder.ts` is the use case consumed by the status page. It depends on the port, not on Kysely.
- `catalog/infrastructure/persistence/sqlite/SqliteProviderRepository.ts` implements the port, orders by name and maps rows to `Provider` primitives.
- `composition/container.ts` wires the SQLite implementation into the use case.
- No create, update or delete path is exposed yet.

### 4.6 `GET /api/health`

Implements the contract in [api.md](../api.md) §7 without adding fields.

- The check performs one cheap `SELECT 1` plus the pending-migration count through `shared/infrastructure/db/migrations.ts`.
- Failures map to the documented codes (`DATABASE_UNAVAILABLE`, `MIGRATIONS_PENDING`); no path, SQL text or stack trace is added.
- The response is `Cache-Control: no-store`.

### 4.7 Temporary status page

- `/` renders the shared layout with the five navigation destinations from [frontend.md](../frontend.md) §2 and a system panel: app version, database status, migration status and active provider count from `ActiveProvidersFinder`.
- The page states that catalog, benchmarks and analytics are not available yet.
- `/history`, `/history/[id]`, `/analytics` and `/admin` are not created; they resolve to the 404 page until their slices. The navigation only links to destinations that exist in the slice.
- Unknown routes render `/404` with a link back to `/`.
- The page is server-rendered, keyboard operable, uses semantic headings and does not rely on colour alone for status.
- This page is explicitly temporary and is replaced when the composer and admin slices land; it is not a product feature.

### 4.8 Logging and errors

- One JSON object per line on stdout: `timestamp`, `level`, `message`, `requestId`, `route`, `method`, `status`, `durationMs`, `errorCategory`.
- Redaction is centralised: keys matching `authorization`, `cookie`, `api_key`, `apikey`, `token`, `secret`, `password` are replaced with `[REDACTED]` before serialization.
- Every request receives a request ID (`crypto.randomUUID()`), returned in `x-request-id` and included in error envelopes.
- Unexpected errors return the generic `500` envelope and log the stack server-side only.

### 4.9 Deployment

- Multi-stage `Dockerfile` on `node:24-bookworm-slim` (glibc, matching the published `better-sqlite3` prebuild).
- Build stage: `npm ci`, `npm run build`. Runtime stage: `npm ci --omit=dev`, `dist/`, `migrations/`, `seeds/`, `kysely.config.ts`, `docker/entrypoint.sh`, owned by the non-root `node` user.
- `docker/entrypoint.sh` runs `npx --no-install kysely migrate:latest`, fails the container if it exits non-zero, then `exec node ./dist/server/entry.mjs`.
- `docker-compose.yml`: one service, `env_file: .env` (optional, untracked), named volume `llm-arena-data:/data`, `DATABASE_PATH=/data/llm-arena.sqlite`, `HOST=0.0.0.0`, `PORT=4321`, `restart: unless-stopped`, health check every 10s with 3 retries.
- Health check uses the Node runtime, not `curl`: `node -e "fetch('http://127.0.0.1:4321/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`.
- `docker compose down` keeps the volume; `down -v` is the only destructive command and is never automatic.

### 4.10 Scripts

| Script | Command |
| --- | --- |
| `dev` | `astro dev` |
| `build` | `astro build` |
| `start` | `node ./dist/server/entry.mjs` |
| `typecheck` | `astro check` |
| `test` | `vitest run` |
| `db:migrate` | `kysely migrate:latest` |
| `db:make` | `kysely migrate:make` |
| `db:seed` | `kysely seed:run` |

## 5. Invariants

- Unknown is never `0`; this slice has no metrics, so it must not introduce placeholder zeros.
- No credential value, environment inventory, SQL text or stack trace reaches the browser or the logs.
- Migrations are ordered, applied once, never edited after application and never created at request time.
- The pragmas are verified, not assumed, on the real connection used by the application.
- The application does not create schema outside the Kysely migrator and never mutates `kysely_migration`.
- The container writes only inside `/data` and its own temporary directory.
- Tests never call a provider and never require credentials.

## 6. Required test scenarios

**Persistence integration** (`tests/contexts/arena/shared/infrastructure/persistence/*.integration.test.ts`):

- Clean temporary file migrates to `0001_create_providers` and records it in `kysely_migration`.
- Running `migrateToLatest` twice is a no-op and does not re-run the migration.
- `down` then `up` restores an empty `providers` table.
- Effective pragmas are `foreign_keys = 1`, `journal_mode = wal`, `busy_timeout = 5000`, `synchronous = 1`.
- `protocol` CHECK rejects an unknown protocol; `send_session_header` and `active` reject values outside `0`/`1`.
- The unique `name COLLATE NOCASE` index rejects `OpenRouter` and `openrouter` as separate rows.
- Closing and reopening the same file retains committed rows (WAL behavior).

**Catalog domain and use case** (`tests/contexts/arena/catalog/**/*.test.ts`):

- `Provider.mother.ts` builds valid primitives; `ProviderId` rejects a non-UUID.
- `ActiveProvidersFinder` returns the repository result unchanged with a fake `ProviderRepository` from `application/find/__mocks__/`, proving it does not depend on Kysely.

**Catalog SQLite repository** (`tests/contexts/arena/catalog/infrastructure/persistence/sqlite/*.integration.test.ts`):

- `findActive()` returns `[]` on an empty table.
- Inactive rows are excluded, rows are ordered by name and `send_session_header` maps to a boolean.

**HTTP** (`tests/http/*.e2e.test.ts`):

- `/api/health` returns `200` with the documented shape on a migrated database.
- `/api/health` returns `503` with `MIGRATIONS_PENDING` when a migration is unapplied.
- `/api/health` returns `503` with `DATABASE_UNAVAILABLE` when the database cannot be opened.
- Health and error responses contain no `DATABASE_PATH`, environment value or stack trace.
- `/` returns `200`, renders version, database status and provider count, and is valid HTML with one `h1`.
- The status page fails safely with a generic message when `ProviderRepository` rejects, without leaking the database path.
- An unknown route returns the 404 page with status `404`.
- `x-request-id` is present and reused inside the error envelope.

**Config** (`tests/contexts/arena/shared/infrastructure/config/*.test.ts`):

- Defaults apply when variables are absent.
- Invalid `PORT` and `LOG_LEVEL` abort startup without echoing the value.

**Docker** (manual, reported in the slice summary):

- `docker compose up --build` reaches the healthy state and serves both routes.
- Restart preserves data; `docker compose down` keeps the volume.

## 7. Definition of done

- `npm ci`, `npm run typecheck`, `npm test` and `npm run build` pass, with real output reported.
- `docker compose up --build` leaves one healthy service; `/` and `/api/health` respond `200`.
- The container runs as `node`, not `root`, and the SQLite file plus `-wal`/`-shm` live in the mounted volume.
- Restarting the container applies no pending migration and preserves rows.
- No `package.json` dependency is unused, and no Phase 1+ module exists yet.
- The slice summary states which checks ran, which were skipped and why.

## 8. Risks and open decisions

- **Astro adapter environment**: `@astrojs/node` does not load `.env`. Compose must pass variables explicitly; `astro dev` reads `.env` differently. Verify both paths during research.
- **`kysely-ctl` at runtime**: it is a production dependency and must load `kysely.config.ts` through `jiti` inside the image. Verify the built image, not only the local shell.
- **`better-sqlite3` prebuild**: if the image platform has no prebuild, the build needs `python3`/`make`/`g++`. Prefer the prebuild and fail loudly.
- **Health check semantics**: whether Docker should restart on `503` or only report unhealthy is an operational decision to confirm; this spec assumes `restart: unless-stopped` without exit-on-unhealthy.
- **Temporary status page**: confirm during research that a placeholder `/` is acceptable, or move the health summary to `/status` and leave `/` absent until the composer slice.
- **Type checking**: confirm whether `astro check` alone covers `src/` and `tests/`, or whether an additional `tsc --noEmit` is required.
- **Logger**: a dependency-free JSON logger is the default; adding a logging library needs an explicit decision.
