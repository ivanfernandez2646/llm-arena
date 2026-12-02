# LLM Arena

Lightweight local/private web app for running one prompt against selected LLMs and comparing cost, speed, token usage and reliability. Results persist for history and aggregates.

## Working agreement

- Communicate with the user in Spanish. Write repository artifacts, documentation and code identifiers in English.
- Follow the Codely Agent Harness for generic RPI planning/implementation. Do not recreate its commands or workflows here.
- Do not start implementation or RPI implementation plans without explicit approval after Phase 0.
- Keep changes consistent with the specifications; update the relevant spec when a decision changes.
- Prefer small, verified decisions. Label assumptions and unresolved questions instead of presenting them as facts.

## Mandatory constraints

- Node.js 24 LTS and TypeScript.
- Astro frontend/server and Docker Compose deployment.
- Vitest, database migrations and idempotent, non-destructive seeds.
- OpenAI-compatible HTTP providers initially; no native-provider SDK sprawl.
- SQLite is accessed through Kysely with `better-sqlite3`; schema changes use ordered migrations.
- Interactive UI uses React islands; HTTP input is validated with Zod.
- No authentication in the initial local/private version.
- Provider API keys come from environment variables. Never store, return or log their values.
- Do not replace mandatory technologies without explicit user approval.

## Core invariants

- Code is organised under `src/contexts/arena/` as bounded contexts (`catalog`, `pricing`, `benchmarking`, `analytics`) with `domain`, `application` and `infrastructure` layers, plus a `shared` kernel. Cross-context calls use application use cases or shared types, never another context's tables or infrastructure.
- The normal benchmark UI exposes prompt and model selection, not advanced per-model tuning.
- Failures are isolated per model; no automatic benchmark retries.
- Unknown metrics/costs are not zero. Use the exact formulas in `docs/benchmarking.md` and `docs/pricing.md`.
- Historical provider, model, settings and price snapshots are immutable.
- Administrative edits and seeds must not rewrite benchmark history.

## Naming conventions

A file is named after its primary export, using the same spelling. Only the contractual suffixes below are allowed; no `-new`, `-v2`, `-final`, `-copy` or personal abbreviations.

| Artifact | Convention | Examples |
| --- | --- | --- |
| Documentation | `kebab-case.md` | `docs/domain-model.md`, `docs/specs/000-walking-skeleton.md` |
| Directories | `camelCase` when compound, lowercase when a single word | `eventBus/`, `inMemory/`, `persistence/`, `sqlite/` |
| Classes, interfaces, types, Astro components | `PascalCase` matching the export | `Provider.ts`, `ProviderRepository.ts`, `Layout.astro` |
| Function or constant modules | `camelCase` matching the export | `formatCost.ts`, `parseSseFrame.ts` |
| Domain events | `<Aggregate><PastTense>DomainEvent.ts` | `ProviderCreatedDomainEvent.ts` |
| Astro pages and API routes | `kebab-case`, mirroring the URL | `pages/history/[id].astro`, `pages/api/benchmarks/[id]/events.ts` |
| React islands | `PascalCase.tsx` | `ModelPicker.tsx` |
| Hooks | `use` + `PascalCase` | `useBenchmarkStream.ts` |
| Migrations | `NNNN_snake_case.ts`, zero-padded, never renumbered | `0001_create_providers.ts` |
| Seeds | `NNNN_snake_case.ts` | `0001_providers.ts` |
| Test doubles and fixtures | `__mocks__/<Port>Mock.ts`, `<Subject>.mother.ts` | `ProviderRepositoryMock.ts`, `Provider.mother.ts` |
| Configuration and tooling | lowercase with dots | `astro.config.mjs`, `kysely.config.ts`, `vitest.config.ts`, `docker-compose.yml` |
| Shell scripts | lowercase, kebab when compound | `entrypoint.sh` |
| SQL identifiers | `snake_case` | `send_session_header` |

Rules:

- One class per file in `domain/`, `application/` and `infrastructure/`.
- Action folders are lowercase verbs: `application/create/`, `find/`, `search/`, `update/`, `deactivate/`.
- Identifiers are English, without accents, spaces or uppercase file extensions.
- Migrations and slice specs are append-only; numbers are never reused.

Test file suffixes are defined in [testing.md](docs/testing.md) §2: `.test.ts`, `.integration.test.ts` and `.e2e.test.ts`.

## Repository map

```text
AGENTS.md                 Project entry point and working rules
PHASE-0.md                Phase 0 brief
.agents/
  plans/                  Future Codely RPI plans
  skills/                 Project-specific OpenCode skills
docs/
  requirements.md         Product scope and acceptance requirements
  architecture.md         Runtime, technical decisions and module boundaries
  domain-model.md         Entities, states and cross-entity invariants
  providers.md            Provider protocol and compatibility matrix
  benchmarking.md         Execution lifecycle and metric definitions
  pricing.md              Price versions and exact cost semantics
  analytics.md            Aggregate populations and calculations
  persistence.md          Logical persistence, migrations and seed rules
  api.md                  HTTP/SSE contracts
  frontend.md             Pages, interactions and accessibility
  testing.md              Test layers and required scenarios
  specs/
    README.md             Slice order and spec template
    NNN-*.md              Per-slice specs (union of criteria); input for RPI plans
```

The files directly under `docs/` are **criteria**: the durable decisions for each area. A file under `docs/specs/` is a **spec**: the union of the criteria that apply to one vertical slice, written just before its RPI plan. Plans live in `.agents/plans/` and are generated from a spec with the Codely harness.

Read only the criteria relevant to the current task. They are the source of truth; this file intentionally does not duplicate them.

## Project skills

OpenCode discovers `.agents/skills/<skill-id>/SKILL.md` natively. Do not create duplicate copies or symlinks unless another tool requires them.

| Skill | Load when |
| --- | --- |
| `provider-integration` | Adding/changing providers, OpenAI-compatible requests, streaming usage or provider errors. |
| `benchmark-metrics` | Changing benchmark scheduling, lifecycle, TTFT, latency, throughput or reliability semantics. |
| `pricing` | Adding price versions or changing estimated-cost calculation/display/aggregation. |
| `database` | Changing persistence, repositories, migrations, seeds, transactions or startup recovery. |
| `testing` | Adding tests or changing test infrastructure, fixtures, clocks or provider mocks. |
| `domain-design` | Adding or changing aggregates, value objects, use cases or composition wiring. |

Skills contain task checklists and links to detailed specs. They complement, rather than replace, Codely's generic planning and implementation skills.

## Verification and security

- Run the relevant Vitest suites and TypeScript checks for implementation changes; report skipped or failed checks accurately.
- Tests must not consume real provider APIs or require credentials.
- Keep provider traffic and metric measurement server-side. Never expose secrets through API responses, SSE, logs or fixtures.
- Do not install dependencies, create application source/migrations/schemas or execute implementation workflows during Phase 0.
