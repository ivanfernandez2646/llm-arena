import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// Creates the analytics_samples table exactly as specified in docs/persistence.md §3.6.
// Derived read model owned by analytics: no foreign key points at benchmark tables
// and rows are upserted by result_id guarded by source_revision.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('analytics_samples')
    .addColumn('result_id', 'text', (col) => col.primaryKey())
    .addColumn('benchmark_id', 'text', (col) => col.notNull())
    .addColumn('benchmark_started_at', 'text', (col) => col.notNull())
    .addColumn('model_id', 'text')
    .addColumn('provider_id', 'text')
    .addColumn('provider_name_snapshot', 'text', (col) => col.notNull())
    .addColumn('model_display_name_snapshot', 'text', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('error_category', 'text')
    .addColumn('ttft_ms', 'integer')
    .addColumn('total_ms', 'integer')
    .addColumn('generation_tps', 'text')
    .addColumn('input_tokens', 'integer')
    .addColumn('output_tokens', 'integer')
    .addColumn('estimated_cost_usd', 'text')
    .addColumn('cost_state', 'text', (col) => col.notNull())
    .addColumn('source_revision', 'integer', (col) => col.notNull())
    .addColumn('projected_at', 'text', (col) => col.notNull())
    .addCheckConstraint(
      'analytics_samples_status_check',
      sql`status IN ('succeeded', 'failed', 'timed_out', 'interrupted')`,
    )
    .addCheckConstraint(
      'analytics_samples_error_category_check',
      sql`error_category IS NULL OR error_category IN ('configuration', 'authentication', 'rate_limit', 'timeout', 'network', 'provider', 'invalid_response', 'interrupted', 'unknown')`,
    )
    .addCheckConstraint(
      'analytics_samples_cost_state_check',
      sql`cost_state IN ('calculated', 'unavailable')`,
    )
    .addCheckConstraint('analytics_samples_source_revision_check', sql`source_revision >= 0`)
    .execute();

  await db.schema
    .createIndex('analytics_samples_started_at_idx')
    .on('analytics_samples')
    .column('benchmark_started_at', 'desc')
    .execute();
  await db.schema
    .createIndex('analytics_samples_model_started_at_idx')
    .on('analytics_samples')
    .columns(['model_id', 'benchmark_started_at'])
    .execute();
  await db.schema
    .createIndex('analytics_samples_provider_started_at_idx')
    .on('analytics_samples')
    .columns(['provider_id', 'benchmark_started_at'])
    .execute();
  await db.schema
    .createIndex('analytics_samples_status_idx')
    .on('analytics_samples')
    .column('status')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('analytics_samples_status_idx').ifExists().execute();
  await db.schema.dropIndex('analytics_samples_provider_started_at_idx').ifExists().execute();
  await db.schema.dropIndex('analytics_samples_model_started_at_idx').ifExists().execute();
  await db.schema.dropIndex('analytics_samples_started_at_idx').ifExists().execute();
  await db.schema.dropTable('analytics_samples').ifExists().execute();
}
