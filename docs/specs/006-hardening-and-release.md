# Spec 006 — Hardening and Release

## 1. Goal and visible outcome

The operator can run LLM Arena from a clean checkout with Docker Compose, restart it without losing history, launch a comparison, inspect history and analytics, and trust that no provider credential appears in the browser, logs or fixtures.

This slice adds no product feature. It closes accessibility, redaction, recovery, deployment and provider-evidence gaps so the acceptance boundary in [requirements.md](../requirements.md) §7 is met and can be demonstrated.

## 2. In scope / out of scope

In scope:

- Accessibility audit and fixes across composer, results, history, analytics and admin.
- Log, error, SSE and fixture redaction audit with sentinel tests.
- Graceful shutdown, startup recovery, restart persistence and backup/restore verification.
- Reproducible multi-stage image, Compose service, health check and entrypoint.
- Provider verification evidence and catalog status updates.
- Full acceptance test matrix and operator runbook.
- Final documentation pass and known-limitations record.

Out of scope:

- New catalog, benchmark, pricing or analytics capabilities.
- Authentication, authorization, public exposure or abuse protection.
- Horizontal scaling, distributed workers, queues or a second process.
- Automatic model discovery, automatic price synchronization or provider SDKs.
- Retention, archival, deletion endpoints or backup automation.
- Changes to metric, price, lifecycle or percentile formulas.

## 3. Source criteria

| Criterion | Sections used |
| --- | --- |
| [requirements.md](../requirements.md) | §3 trust boundary, §4 all functional requirements, §5 NFR-01 to NFR-09, §7 acceptance boundary |
| [architecture.md](../architecture.md) | §4 process model, §7 configuration, §8 database access, §9 deployment, §10 observability and security |
| [persistence.md](../persistence.md) | §4 integrity, §5 connection setup, §6 migrations, §8 recovery, §10 backup and retention |
| [providers.md](../providers.md) | §4 compatibility matrix, §6 error mapping, §7 verification checklist |
| [frontend.md](../frontend.md) | §7 shared states, §8 accessibility, §9 boundaries |
| [benchmarking.md](../benchmarking.md) | §7 failure classification, §8 shutdown, §9 comparability limitations |
| [api.md](../api.md) | §2 error envelope, §5 SSE, §7 health, §9 absent endpoints |
| [testing.md](../testing.md) | §2 layers, §7 API and UI, §8 fixtures, §9 quality gates, §10 manual verification |

## 4. Contract

### 4.1 Redaction and secret hygiene

- The only credential source is `process.env[apiKeyEnv]` at dispatch. No credential value is stored, returned, logged or placed in a fixture.
- Structured logs contain request ID, route, duration, status and safe error category. Prompts, response text, authorization headers, environment inventories, base URLs of secret-bearing requests and raw provider bodies are excluded.
- Error envelopes include a safe message, optional field errors and request ID. They include no SQL, stack trace, database path, environment value or provider payload.
- SSE payloads contain the same safe statuses and messages as REST.
- A sentinel environment value is used only in redaction tests; tests assert its absence from logs, responses, events and HTML.
- Fixtures are English, minimal and free of real credentials or personal data. Recorded provider fixtures are sanitized before review.

### 4.2 Accessibility

- Semantic landmarks, one `h1` per page, labelled forms and tables, and a logical heading order.
- All controls are keyboard operable with visible focus; no keyboard trap.
- Status and error meaning is conveyed by text or icon as well as color.
- Live regions announce benchmark completion and failures once, not every token.
- Numeric results use consistent units and locale-aware display while the API keeps raw values; estimated USD and provider-reported units are labelled distinctly.
- Tables scroll horizontally inside their container on narrow screens; the page never scrolls horizontally.
- Reduced-motion preferences are respected; streaming text is not animated.
- Empty, loading, validation, server-error and disconnected states exist in every server-backed region.

### 4.3 Recovery, shutdown and backup

- On `SIGTERM`/`SIGINT`: stop accepting work, stop scheduling, abort active provider requests with a bounded timeout, flush terminal state, then close the database.
- On startup: apply migrations, verify none are pending, recover non-terminal results to `interrupted`, rebuild the analytics projection, then serve.
- Restarting the container against the same volume preserves history, snapshots and aggregates.
- A backup is taken after a WAL checkpoint or through SQLite's backup mechanism; copying only the main file while WAL is active is documented as invalid.
- Restore into a fresh volume is exercised and produces the same visible history and analytics.
- The volume is the durable artifact; resetting it is an explicit operator action and never an automatic behavior.

### 4.4 Deployment reproducibility

- Multi-stage Dockerfile on `node:24-bookworm-slim`, `npm ci`, committed lockfile and production dependencies that include `kysely-ctl`.
- Runtime image contains `kysely.config.ts`, `migrations/`, `seeds/` and the built Astro standalone server.
- Entrypoint applies `kysely migrate:latest`, verifies readiness, then starts `node ./dist/server/entry.mjs`.
- One Compose service with `env_file`, the `/data` named volume, `restart: unless-stopped` and a health check against `/api/health`.
- Non-root runtime user; no secrets in the image, Compose file or repository. `.env.example` contains variable names and placeholders only.
- Effective pragmas are verified at boot, not assumed.
- The operator runbook documents prerequisites, environment variable names, compose commands, migration and seed commands, backup/restore, provider smoke tests and known limitations.

### 4.5 Provider verification evidence

Before a provider is presented as verified, run the checklist in [providers.md](../providers.md) §7 with an explicitly authorized key and a low-cost prompt:

1. Streamed response with `include_usage`.
2. First delta is text; TTFT measured from it.
3. Final usage values recorded; provider cost present or absent.
4. Valid terminal marker.
5. One authentication or entitlement error with a safe category.

Evidence is recorded per provider and model with date, status, usage behavior, cost behavior and limitations. OpenCode Go stays marked limited/unverified until it is actually exercised. Gemini's beta compatibility and OpenRouter credit units stay documented as limitations.

Manual smoke tests are recorded actions, never CI prerequisites. The automated suite uses scripted streams only.

### 4.6 Acceptance matrix

| Area | Requirements | Evidence |
| --- | --- | --- |
| Catalog | REQ-CAT-01 to REQ-CAT-08 | Slice 001/002 end-to-end tests, admin UI checks, seed idempotence |
| Execution | REQ-RUN-01 to REQ-RUN-09 | Slice 003/004 provider-contract tests, concurrency and SSE tests, restart check |
| Metrics | REQ-MET-01 to REQ-MET-07 | Unit fixtures for TTFT, total time, throughput, usage, cost and error categories |
| History and analytics | REQ-HIS-01 to REQ-ANA-04 | Persistence fixtures, projection reconciliation, analytics contract tests |
| Runtime | NFR-01 to NFR-09 | Typecheck, full suite, Compose build/up, health, accessibility and redaction checks |

The matrix is a checklist, not a replacement for the detailed scenarios in each slice spec. A row without current evidence is reported as incomplete rather than assumed.

## 5. Invariants

- No metric, price, lifecycle, percentile or aggregation formula changes in this slice.
- No new endpoint, migration or catalog capability is introduced except what a defect fix strictly requires.
- Historical benchmarks, snapshots, prices and projection rows remain immutable to catalog edits.
- No automatic retry, provider fallback or hidden repetition is introduced.
- Credentials and environment values never reach the browser, logs, SSE, events or fixtures.
- The application remains single-process, same-origin, unauthenticated and trusted-local.
- Migrations remain ordered, append-only and never edited after application.
- Automated tests never require real provider credentials or consume paid APIs.
- A skipped, failed or unrun check is reported honestly.

## 6. Required test scenarios and verification

**Static and unit**:

- `npm run typecheck` passes with `strict` and `noUncheckedIndexedAccess`.
- Full Vitest suite passes, including all unit, provider-contract, persistence, SSE, analytics and end-to-end suites.
- Metric, pricing, percentile and projection fixtures still match their reference values after hardening.

**Persistence and recovery**:

- Restart with `pending`, `running` and `streaming` rows recovers them to `interrupted` without replaying requests.
- Restart preserves succeeded, failed, timed-out and interrupted history and analytics.
- Running migrations, recovery and projection rebuild twice is idempotent.
- A WAL-safe backup restores into a fresh volume with identical visible history.
- Closing and reopening the database retains all committed data.

**Deployment**:

- `docker compose build` succeeds from a clean checkout.
- `docker compose up` starts, applies migrations, passes the health check and serves `/`.
- Restarting the service keeps the volume and history.
- The runtime runs as a non-root user and contains no secret.
- The health check returns `503` when the database is unavailable or a migration is pending.

**Security**:

- Sentinel-value tests prove redaction in API responses, error envelopes, SSE payloads, logs and HTML.
- Authorization headers, prompts and raw provider bodies are absent from logs.
- Fixtures contain no real credential or personal data.
- Provider errors expose only a category, safe message, optional HTTP status and request ID.

**SSE and failure behavior**:

- Disconnecting one browser does not stop provider attempts.
- A reconnect receives a fresh snapshot.
- Slow subscribers do not block database writes.
- One failing model does not cancel peers.

**UI and accessibility**:

- Composer, results, history, analytics and admin are keyboard operable with visible focus.
- Status is conveyed by text/icon as well as color.
- Completion is announced once; tokens are not announced.
- Tables remain usable on narrow screens without page-level horizontal scrolling.
- `0`, empty text and unavailable values are visually distinct.
- Reduced-motion and zoom checks pass.

**Manual provider evidence**:

- Each provider's checklist result is recorded in [providers.md](../providers.md) or a linked evidence file.
- Any unverified or restricted provider remains visibly labelled in the catalog documentation.

## 7. Definition of done

- The acceptance boundary in [requirements.md](../requirements.md) §7 is demonstrated end to end on a clean checkout.
- The full suite, typecheck, Compose build, health check, restart and restore checks are reported with actual output.
- Accessibility and redaction checklists have no open critical item.
- Provider evidence is recorded; unverified or restricted providers are labelled instead of implied to work.
- The runbook covers start, seed, backup, restore, smoke test, upgrade and known limitations.
- No automated test calls a real provider and no secret is present in the repository or image.

## 8. Risks and open decisions

- Provider smoke tests require exported keys and explicit authorization. If keys are unavailable, provider evidence remains incomplete and the providers must be documented as unverified; this is a blocked acceptance item, not a pass.
- Gemini's OpenAI-compatibility layer is beta and may change; re-verify before release.
- OpenCode Go may restrict non-coding-agent traffic. Its catalog entry stays limited/unverified until evidence exists.
- SSE behind a buffering reverse proxy is unsupported unless the operator configures streaming; the runbook must state the supported local/private topology.
- Prebuilt `better-sqlite3` binaries may be unavailable on some deployment architectures; the image build then requires a C++ toolchain, which must be documented.
- Node 24 is in maintenance LTS; the upgrade path to the next LTS is a future decision.
- No authentication exists. Exposing the app beyond a trusted machine is unsupported and must be stated prominently.
- Backup automation and retention are not implemented in the MVP; the runbook defines a manual, verified procedure.
