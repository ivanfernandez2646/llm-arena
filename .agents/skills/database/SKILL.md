---
name: database
description: Change LLM Arena SQLite persistence, repositories, migrations, idempotent seeds, transactions, historical snapshots or startup recovery safely.
---

# Database

## Required context

Read [persistence.md](../../../docs/persistence.md), [domain-model.md](../../../docs/domain-model.md), and the selected tooling decision in [architecture.md](../../../docs/architecture.md).

## Change checklist

1. Reproduce the persistence concern with a real temporary SQLite database before changing repository or migration behavior.
2. Add a new ordered migration for an existing deployed shape. Never edit an already-applied migration, create a schema outside the Kysely migration runner or modify `kysely_migration` tables. Production rollback is a forward-fix migration, not a down migration.
3. Keep foreign keys enabled per connection and preserve the documented WAL/busy-timeout initialization. Do not assume SQLite settings persist across new connections. For case-insensitive lookups remember that a `COLLATE NOCASE` index enforces uniqueness but does not change BINARY column comparisons: queries must apply the case-insensitivity explicitly (for example `upper(name) = ?`).
4. Keep benchmark creation plus all initial results atomic. Terminal result updates and aggregate status/revisions must not expose a false completed state before commit.
5. Store decimal prices/costs as canonical decimal strings and unknown measurements distinctly from zero.
6. Preserve immutable provider/model/settings/price snapshots. Deactivate catalog records instead of hard-deleting history.
7. Keep seeds repeatable and non-destructive: stable seed identities, no duplicates, no overwriting operator edits and no live provider calls.
8. Reconcile non-terminal work from a prior process to `interrupted` without replaying requests.
9. Test clean migration, supported upgrade paths, reopen/WAL behavior, foreign keys, uniqueness, transaction rollback, repeated seeds and preservation of admin edits.
10. Run persistence and analytics integration tests and TypeScript checks; report any unrun upgrade path explicitly.
11. Comments in persistence code are only for genuinely tricky SQLite, transaction or ordering behavior (architecture.md §Code-comment policy). Schema-to-spec mappings belong in the migration header or `docs/persistence.md`, not sprinkled through repository code.

## Stop and clarify

Stop before adding a second database, distributed queue, destructive reset, automatic history backfill or a migration that can expose provider secrets. These need an explicit architectural/product decision.
