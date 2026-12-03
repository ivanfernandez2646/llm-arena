import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// Creates the benchmarks table exactly as specified in docs/persistence.md §3.4.
// common_settings_json is an immutable validated snapshot; history is never rewritten.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('benchmarks')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('prompt', 'text', (col) => col.notNull())
    .addColumn('common_settings_json', 'text', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('started_at', 'text', (col) => col.notNull())
    .addColumn('finished_at', 'text')
    .addColumn('revision', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('created_at', 'text', (col) => col.notNull())
    .addCheckConstraint(
      'benchmarks_prompt_check',
      sql`trim(prompt) <> ''`,
    )
    .addCheckConstraint(
      'benchmarks_status_check',
      sql`status IN ('running', 'succeeded', 'partial_failure', 'failed', 'interrupted')`,
    )
    .addCheckConstraint('benchmarks_revision_check', sql`revision >= 0`)
    .execute();

  await db.schema
    .createIndex('benchmarks_started_at_idx')
    .on('benchmarks')
    .column('started_at', 'desc')
    .execute();
  await db.schema
    .createIndex('benchmarks_status_started_at_idx')
    .on('benchmarks')
    .columns(['status'])
    .column('started_at', 'desc')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('benchmarks_status_started_at_idx').ifExists().execute();
  await db.schema.dropIndex('benchmarks_started_at_idx').ifExists().execute();
  await db.schema.dropTable('benchmarks').ifExists().execute();
}
