---
name: "2026_12_01-walking_skeleton"
description: "Walking skeleton: a deployable Astro application that migrates SQLite, serves a temporary status page and a health endpoint, and runs in Docker Compose."
created_at: "2026-12-01T21:22:43Z"

created_by:
  tool: "Claude Code"
  model:
    name: "Grok"
    version: "4.7"
    reasoning_effort: "high"

implemented_by:
  tool: "Claude Code"
  model:
    name: "DeepSeek"
    version: "4.1-flash"
    reasoning_effort: "high"

last_implementation_at: "2026-12-01T21:54:46Z"
has_completed_all_phases: false
---

# Walking Skeleton

## Goal

Turn the documentation-only repository into a deployable application: it builds, starts with a migrated SQLite database, serves `/` and `/api/health`, and runs in Docker Compose with a persistent volume. Nothing about providers, models or benchmarks is usable yet; the slice proves the infrastructure and the HTTP to service to repository to database path.

## Context

The repository currently contains only documentation and project skills. No `package.json`, `src/`, migrations or tests exist, so every file below is created by this plan.

Spec and criteria this plan applies, without redefining them:

- [docs/specs/000-walking-skeleton.md](../../../docs/specs/000-walking-skeleton.md): the slice contract, invariants and required test scenarios.
- [docs/architecture.md](../../../docs/architecture.md): §2 stack, §5 dependency rules, §7 configuration, §8 database access, §9 deployment, §10 observability.
- [docs/persistence.md](../../../docs/persistence.md): §2 physical conventions, §3.1 `providers`, §5 pragmas, §6 migrations, §7 seeds.
- [docs/api.md](../../../docs/api.md): §2 error envelope, §7 `GET /api/health`.
- [docs/frontend.md](../../../docs/frontend.md): §2 navigation, §7 shared UI states, §8 accessibility.
- [docs/testing.md](../../../docs/testing.md): §2 test layers and suffixes, §6 persistence integration, §9 quality gates.
- [AGENTS.md](../../../AGENTS.md): naming conventions and bounded-context layout.

Project skills to load while implementing: [.agents/skills/database/SKILL.md](../../skills/database/SKILL.md) and [.agents/skills/testing/SKILL.md](../../skills/testing/SKILL.md).

Decisions confirmed while planning:

- The temporary status page lives at `/` and is replaced when the composer slice lands.
- Type checking is `astro check` for `src/` plus `tsc --noEmit` so `tests/` is covered, since `astro check` does not include it.
- No domain events, no `EventBus` and no `pricing` or `benchmarking` modules in this slice.
- A dependency-free JSON logger; no logging library.
- Docker `restart: unless-stopped` without exit-on-unhealthy: a `503` reports the container unhealthy, it does not restart it.

## Phases

### Phase 1: Runnable project and temporary status page

Description: A Node 24 Astro server project that typechecks, builds and serves a temporary status page at `/` inside the shared layout, with a system panel whose values are placeholders because no database exists yet. This is the first thing the operator can open.

Public contracts:

- Application services: none yet. The page renders static placeholder values and does not import `composition/` or any context.
- Test suites:
  - `tests/http/statusPage.e2e.test.ts`
    - `/` returns `200`.
    - The response is valid HTML with exactly one `h1`.
    - The page states that catalog, benchmarks and analytics are not available yet.
  - `tests/http/notFound.e2e.test.ts`
    - An unknown route renders the not-found page with status `404` and a link back to `/`.
- UI copy:
  - Page heading stating this is a temporary status page.
  - System panel labels: application version, database status, migration status, active provider count. Values are explicit placeholders (for example `not connected yet`), never `0` and never a fake `ok`.
  - Notice that catalog, benchmarks and analytics are not available yet.
  - Navigation lists only destinations that exist: `/`. `/history`, `/analytics` and `/admin` are not created and are not linked.
  - Not-found page with a link back to `/`.

To-do:

- [x] Initialise the npm project with `engines.node` set to `>=24 <25`, `"type": "module"` and the scripts from spec §4.10: `dev`, `build`, `start`, `test`, `db:migrate`, `db:make`, `db:seed`.
- [x] Add `typecheck` as `astro check && tsc --noEmit`, so `tests/` is type checked as well as `src/`.
- [x] Add the Astro 7 server skeleton: `astro.config.mjs` with `output: 'server'` and `@astrojs/node` in `standalone` mode, `tsconfig.json` with `strict` and `noUncheckedIndexedAccess`, `vitest.config.ts` with the Node environment and the `tests/` include.
- [x] Pin the stack from [docs/architecture.md](../../../docs/architecture.md) §2 at implementation time and record the resolved versions in the slice summary: Astro 7, `@astrojs/node` 11, Zod 4, Vitest 5. Do not add React, Kysely or `better-sqlite3` yet; they have no consumer in this phase.
- [x] Create [src/layouts/Layout.astro](../../../src/layouts/Layout.astro) with semantic landmarks, a skip link, visible focus styles and navigation that links only to `/`.
- [x] Create [src/pages/index.astro](../../../src/pages/index.astro) rendering the temporary status page and the system panel with placeholder values, and [src/pages/404.astro](../../../src/pages/404.astro).
- [x] Add the two HTTP test files above, exercising the built handlers without a database.
- [x] Verify the changes with `npm run typecheck`, `npm test` and `npm run build`. Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest a commit message. Do NOT proceed to the next phase until the user explicitly asks.

### Phase 2: Database and the providers read path

Description: The application opens a real SQLite file with verified pragmas, applies the `providers` migration, and the status page shows the live active provider count read through the catalog use case. This proves the page to use case to repository to database path.

Public contracts:

- Application services:
  - `ActiveProvidersFinder.execute(): Promise<Provider[]>`: returns the repository result unchanged. Depends on the `ProviderRepository` port, never on Kysely.
  - `createContainer(deps): Promise<Container>`: builds config, the Kysely connection, the repository and the use case. Tests pass dependencies explicitly. Route handlers use a lazily initialised singleton, so importing a page never opens the database at module load.
  - `Container.close(): Promise<void>`: closes the database connection. Wired to `SIGTERM` and `SIGINT` after refusing new HTTP work.
- Database schema, migration `migrations/0001_create_providers.ts`:
  - Table `providers` per [docs/persistence.md](../../../docs/persistence.md) §3.1: `id TEXT PRIMARY KEY`; `name TEXT NOT NULL`; `base_url TEXT NOT NULL`; `protocol TEXT NOT NULL CHECK (protocol = 'openai_chat_completions')`; `api_key_env TEXT NOT NULL`; `send_session_header INTEGER NOT NULL DEFAULT 0 CHECK (send_session_header IN (0, 1))`; `active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))`; `created_at TEXT NOT NULL`; `updated_at TEXT NOT NULL`.
  - Indexes: unique `(name COLLATE NOCASE)` and `(active)`.
  - `down` drops the table and exists for local development only.
  - `seeds/` exists with a seed provider registered and no domain rows.
- Test suites:
  - `tests/contexts/arena/shared/infrastructure/config/Config.test.ts`
    - Defaults apply when `DATABASE_PATH`, `HOST`, `PORT`, `LOG_LEVEL` and `APP_VERSION` are absent.
    - An invalid `PORT` aborts without echoing the value.
    - An invalid `LOG_LEVEL` aborts without echoing the value.
  - `tests/contexts/arena/shared/infrastructure/persistence/migrations.integration.test.ts`
    - A clean temporary file migrates to `0001_create_providers` and records it in `kysely_migration`.
    - Running `migrateToLatest` twice is a no-op and does not re-run the migration.
    - `down` then `up` restores an empty `providers` table.
    - Effective pragmas are `foreign_keys = 1`, `journal_mode = wal`, `busy_timeout = 5000`, `synchronous = 1`.
    - The `protocol` CHECK rejects an unknown protocol.
    - `send_session_header` and `active` reject values outside `0` and `1`.
    - The unique `name COLLATE NOCASE` index rejects `OpenRouter` and `openrouter` as separate rows.
    - Closing and reopening the same file retains committed rows.
  - `tests/contexts/arena/catalog/domain/Provider.test.ts`
    - `Provider.mother` builds valid primitives.
    - `ProviderId` rejects a non-UUID.
  - `tests/contexts/arena/catalog/application/find/ActiveProvidersFinder.test.ts`
    - Returns the repository result unchanged when given the fake `ProviderRepository` from `application/find/__mocks__/`, proving no Kysely dependency.
  - `tests/contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository.integration.test.ts`
    - `findActive()` returns `[]` on an empty table.
    - Inactive rows are excluded.
    - Rows are ordered by name.
    - `send_session_header` maps to a boolean.
  - Extend `tests/http/statusPage.e2e.test.ts`
    - `/` renders the application version, the database status and the active provider count from `ActiveProvidersFinder`.
    - When `ProviderRepository` rejects, the page fails safely with a generic message and does not leak the database path.

To-do:

- [x] Add Kysely, `better-sqlite3`, `kysely-ctl` and Zod, pinned to the majors in [docs/architecture.md](../../../docs/architecture.md) §2, plus the `kysely.config.ts` dialect and migration/seed providers.
- [x] Create [src/contexts/arena/shared/infrastructure/config/Config.ts](../../../src/contexts/arena/shared/infrastructure/config/Config.ts): read once, validated with Zod, frozen. `DATABASE_PATH` defaults to `./data/llm-arena.sqlite`, `HOST` to `127.0.0.1`, `PORT` to `4321`, `LOG_LEVEL` to `info`, `APP_VERSION` to the `package.json` version. Invalid values abort with one structured log line naming the variable and never printing the value. No provider credential is read.
- [x] Create [src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory.ts](../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory.ts): one shared `better-sqlite3` connection through `SqliteDialect`, parent directory created before opening, pragmas applied and verified on the real connection (`foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout = 5000`, `synchronous = NORMAL`), failing loudly if the effective values differ.
- [x] Create the shared kernel the aggregate needs: `AggregateRoot`, `Nullable`, `StringValueObject`, `RequiredStringValueObject`, `UuidValueObject`, `InvalidArgumentError` under [src/contexts/arena/shared/domain/](../../../src/contexts/arena/shared/domain).
- [x] Create the catalog read path: `Provider`, `ProviderId`, `ProviderRepository` with `findActive(): Promise<Provider[]>` under [src/contexts/arena/catalog/domain/](../../../src/contexts/arena/catalog/domain), `ActiveProvidersFinder` under `catalog/application/find/`, and `SqliteProviderRepository` ordering by name and mapping rows to primitives.
- [x] Create [src/composition/container.ts](../../../src/composition/container.ts) wiring the SQLite repository into the use case, with `createContainer(deps)` and the lazy singleton.
- [x] Write migration `migrations/0001_create_providers.ts` exactly as specified, wire the empty seed set, and add the `db:migrate`, `db:make` and `db:seed` scripts.
- [x] Replace the placeholder panel in [src/pages/index.astro](../../../src/pages/index.astro) with the live version, database status, migration status and active provider count, keeping the safe failure path.
- [x] Add the test suites listed above, each integration file on its own temporary SQLite file with the real migrator. No hand-written schema, no provider calls, no credentials.
- [x] Verify the changes with `npm run typecheck`, `npm test` and `npm run build`. Fix issues if any.
- [x] STOP. Present the changes to the user for review and suggest a commit message. Do NOT proceed to the next phase until the user explicitly asks.

### Phase 3: Health, logging and deployment

Description: `GET /api/health` reports database and migration state, every request carries a redacted structured log line and a request ID, and `docker compose up --build` serves both routes from a non-root container with a persistent volume.

Public contracts:

- HTTP endpoint `GET /api/health`, per [docs/api.md](../../../docs/api.md) §7, with no added fields:
  - `200`: `{ status: "ok", version, database: { connected: true, migrations: "up_to_date", pendingCount: 0 }, checkedAt }` only when the database answers `SELECT 1` and no migration is pending.
  - `503` with the standard error envelope and `error.code = "DATABASE_UNAVAILABLE"` when the database cannot be queried.
  - `503` with `error.code = "MIGRATIONS_PENDING"` when unapplied migrations remain.
  - `Cache-Control: no-store` on every response. No database path, SQL text, environment value or stack trace in any response.
- Error envelope for non-2xx JSON, per [docs/api.md](../../../docs/api.md) §2: `error.code`, `error.message`, optional `error.fields`, `error.requestId`. Unexpected failures return the generic `500` envelope; the stack is logged server-side only.
- Request logging contract: one JSON object per line on stdout with `timestamp`, `level`, `message`, `requestId`, `route`, `method`, `status`, `durationMs`, `errorCategory`. Keys matching `authorization`, `cookie`, `api_key`, `apikey`, `token`, `secret`, `password` are replaced with `[REDACTED]` before serialization. Every request gets `crypto.randomUUID()` returned in `x-request-id` and reused as `error.requestId`.
- Test suites:
  - `tests/http/health.e2e.test.ts`
    - Returns `200` with the documented shape on a migrated database.
    - Returns `503` with `MIGRATIONS_PENDING` when a migration is unapplied.
    - Returns `503` with `DATABASE_UNAVAILABLE` when the database cannot be opened.
    - Responses contain no `DATABASE_PATH`, environment value or stack trace.
    - `x-request-id` is present and reused inside the error envelope.
  - `tests/contexts/arena/shared/infrastructure/logging/Logger.test.ts`
    - A matching sensitive key is serialized as `[REDACTED]`.
    - A non-matching key is preserved.
- Deployment contract:
  - Multi-stage `Dockerfile` on `node:24-bookworm-slim`. Build stage runs `npm ci` and `npm run build`. Runtime stage runs `npm ci --omit=dev` and ships `dist/`, `migrations/`, `seeds/`, `kysely.config.ts` and `docker/entrypoint.sh`, owned by the non-root `node` user.
  - `docker/entrypoint.sh` runs `npx --no-install kysely migrate:latest`, fails the container on a non-zero exit, then `exec node ./dist/server/entry.mjs`.
  - `docker-compose.yml`: one service, optional untracked `env_file: .env`, named volume `llm-arena-data:/data`, `DATABASE_PATH=/data/llm-arena.sqlite`, `HOST=0.0.0.0`, `PORT=4321`, `restart: unless-stopped`, health check every 10s with 3 retries using the Node runtime, not `curl`.
  - `docker compose down` keeps the volume. `down -v` is the only destructive command and is never automatic.
- UI copy: none added. The not-found and status copy from Phase 1 stands.

To-do:

- [ ] Create the dependency-free JSON logger with centralised redaction under [src/contexts/arena/shared/infrastructure/logging/](../../../src/contexts/arena/shared/infrastructure/logging), and the request ID middleware that sets `x-request-id` and the log fields.
- [ ] Create the pending-migration check and `GET /api/health` at [src/pages/api/health.ts](../../../src/pages/api/health.ts), mapping failures to `DATABASE_UNAVAILABLE` and `MIGRATIONS_PENDING` without adding path, SQL text or stack trace.
- [ ] Map unexpected errors to the generic `500` envelope, logging the stack server-side only.
- [ ] Add `health.e2e.test.ts` and `Logger.test.ts` as specified above.
- [ ] Write the multi-stage `Dockerfile`, `.dockerignore`, `docker/entrypoint.sh` and `docker-compose.yml` per the deployment contract. Prefer the published `better-sqlite3` prebuild and fail loudly if the platform has none.
- [ ] Confirm `kysely-ctl` loads `kysely.config.ts` through `jiti` inside the built image, not only in the local shell, and that `@astrojs/node` receives its variables from Compose rather than from a `.env` file.
- [ ] Run the manual Docker checks and record the real output in the slice summary: `docker compose up --build` reaches healthy and serves both routes with `200`; the container runs as `node`, not `root`; the SQLite file plus `-wal` and `-shm` live in the mounted volume; a restart applies no pending migration and preserves rows; `docker compose down` keeps the volume.
- [ ] Verify the changes with `npm run typecheck`, `npm test` and `npm run build`. Fix issues if any.
- [ ] STOP. Present the changes to the user for review and suggest a commit message. Do NOT proceed further until the user explicitly asks.

## Next step

Implement Phase 3: health, logging and Docker deployment.

Data flows from SQLite to the page; next stop, a container to carry it — 🚂 💨 (Turbotuga™ hitches the express, [Codely](https://codely.com)).
