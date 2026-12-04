# Slice Specs

## 1. Purpose

Two different artifacts live under `docs/`:

- **Criteria** (`docs/*.md`): the product and technical decisions. Each file owns one area and is the durable source of truth.
- **Specs** (`docs/specs/NNN-*.md`): one document per vertical slice. A spec is the **union of the criteria that apply to that slice**, assembled so a single RPI iteration can run against it.

The RPI plan for a slice is generated from its spec with the Codely harness and stored in `.agents/plans/`. This directory never contains plans.

## 2. Rules

1. A spec references criteria by link and section. It never copies them.
2. A spec is written before its RPI plan. The full set may be drafted early; each spec is re-checked against the criteria during research and updated before its plan if something changed.
3. If a slice changes a decision, update the criteria document first, then the spec.
4. One slice is one vertical path: migration + repository + service + API + UI + tests.
5. A slice is not done while any layer lacks a real consumer (an endpoint without UI, or UI without API, is not done).
6. Migrations are additive and forward-only. Recorded history and snapshots are immutable from the first write.
7. A slice never redefines a metric, price or lifecycle formula. It applies the criteria as written.

## 3. Spec template

Every spec uses these sections, in this order:

1. **Goal and visible outcome** — what the operator can do after the slice that they could not do before.
2. **In scope / out of scope** — explicit boundary for this iteration.
3. **Source criteria** — links to the exact `docs/*.md` sections this slice applies.
4. **Contract** — entities, migration, API endpoints, UI surfaces and their relationships.
5. **Invariants** — what the slice must not break, quoted from the criteria.
6. **Required test scenarios** — the minimum coverage, from [testing.md](../testing.md).
7. **Definition of done** — observable checks, including typecheck, tests and container startup.
8. **Risks and open decisions** — labeled assumptions and questions to resolve during research.

## 4. Slice order

| # | Slice | Visible outcome | Primary criteria | Done when | Spec |
| --- | --- | --- | --- | --- | --- |
| 0 | Walking skeleton | The app starts with a migrated database, health endpoint and Docker Compose | [architecture](../architecture.md), [persistence](../persistence.md), [testing](../testing.md) | `docker compose up` serves `/` and `/api/health`; migration applied; pragmas verified; suite green | [000](000-walking-skeleton.md) |
| 1 | Provider and model catalog | The operator creates, edits and deactivates providers and models in `/admin` | [requirements](../requirements.md) §4.1, [domain-model](../domain-model.md) §2.1-2.2, [api](../api.md) §4, [frontend](../frontend.md) §6 | Real create/edit/deactivate; `credentialConfigured` never leaks secrets; history intact | [001](001-provider-model-catalog.md) |
| 2 | Price versions | The operator adds immutable prices with an effective date | [pricing](../pricing.md), [domain-model](../domain-model.md) §2.3, [api](../api.md) §4, [frontend](../frontend.md) §6 | Correct price at the exact boundary; exact decimals; versions never mutated | [002](002-price-versions.md) |
| 3 | One model, end to end | One prompt against one model shows TTFT, tokens, cost and errors persisted | [providers](../providers.md), [benchmarking](../benchmarking.md), [domain-model](../domain-model.md) §2.4-2.5, [api](../api.md) §5 | A provider failure does not break the request; TTFT from first text delta; estimated and provider cost kept separate | [003](003-one-model-end-to-end.md) |
| 4 | Astro page consolidation | Five real routes with one shared shell; the hash-router SPA and legacy trees are gone | [frontend](../frontend.md) §2, §7, §8, §10, [architecture](../architecture.md) §5 | Real routes, no broken links, composer and admin CRUD unchanged, one UI pattern | [004](004-astro-page-consolidation.md) |
| 5 | Concurrent comparison, SSE and history | Select N models, watch live streaming, reconnect and browse history | [benchmarking](../benchmarking.md) §8, [api](../api.md) §5, [frontend](../frontend.md) §3-4, [domain-model](../domain-model.md) §5 | Bounded concurrency; per-attempt `t0`; SSE ordered by revision; reconnect from persisted state; recovery to `interrupted` | [005](005-concurrent-comparison.md) |
| 6 | Analytics | Per-model aggregates with filters, percentiles and sample counts | [analytics](../analytics.md), [api](../api.md) §6, [frontend](../frontend.md) §5 | Exact interpolated percentiles; separate populations; `null` never treated as zero; projection rebuilds | [006](006-analytics.md) |
| 7 | Hardening and release | Accessibility, log redaction, recovery, reproducible Compose and provider evidence | [testing](../testing.md), [requirements](../requirements.md) §7, [architecture](../architecture.md) §9-10 | Acceptance limit in `requirements.md` met; provider smoke tests documented | [007](007-hardening-and-release.md) |

**Frontend status.** The frontend for slices 0 to 3 is already built with v0 (design system, composer, history, analytics screens under `src/ui`). Those slices no longer need frontend work in their specs; they only need their backend and their real endpoints connected to the existing UI. Connection status: the composer is wired to the catalog and to the one-model run (slice 3), and the administration CRUD lives in the wired legacy `src/components/admin` sections. History and analytics stay mocked until slices 5 and 6 have a backend. The v0 screens currently render inside one hash-routed SPA island, which slice 4 migrates to the real routes of [frontend](../frontend.md) §2.

The v0 UI entered the repository ahead of its slice, so the composer already runs against the real catalog and the one-model benchmark endpoint. The composer's auto-refresh is a known deviation from slice 3 (manual Refresh only) and is tracked in that spec.

All slices have a spec. A spec is still refined during its RPI research, but without changing the criteria: if a decision changes, the criteria document is updated first.

## 5. Sequencing and parallelism

- The design system (frontend §10) is considered satisfied by the v0 tokens and shared components already in `src/ui`; no separate design-system slice is created.
- On 2026-12-04 the operator prioritized the Astro page consolidation and renumbered the not-yet-implemented slices so the numbering matches execution order: the consolidation became slice 4 (it runs next), concurrent comparison 5, analytics 6 and hardening 7. Implemented slices 0 to 3 were untouched, and slice 5's spec is re-checked against the final page structure before its plan is generated.
- Slice 0 comes first: Astro standalone, `better-sqlite3` and the Docker volume are the technical risks that invalidate everything else.
- Slice 2 can run in parallel with provider research for slice 3.
- The analytics projection and UI can run in parallel with slice 5 once the terminal completion event payload and `/api/analytics/models` contract are frozen; reconciliation makes historical fixtures sufficient.
- The real provider smoke test belongs to slice 3 and requires explicit authorization and exported keys.

## 6. Naming

`NNN-kebab-case.md`, zero-padded and sequential. Existing numbers are never reused; new slices are appended. Recorded exception (2026-12-04): the four not-yet-implemented slices were renumbered once, by explicit operator decision, so the numbering matches execution order; implemented slices are never renumbered.
