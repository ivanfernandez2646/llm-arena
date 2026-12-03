import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// Creates the benchmark_results table exactly as specified in docs/persistence.md §3.5.
// Snapshot columns are written once before dispatch and never updated; no base URL,
// header or credential is stored (docs/domain-model.md §2.5).
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('benchmark_results')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn(
      'benchmark_id',
      'text',
      (col) =>
        col
          .notNull()
          .references('benchmarks.id')
          .onDelete('restrict'),
    )
    .addColumn(
      'model_id',
      'text',
      (col) =>
        col
          .references('models.id')
          .onDelete('set null'),
    )
    .addColumn('provider_name_snapshot', 'text', (col) => col.notNull())
    .addColumn('provider_protocol_snapshot', 'text', (col) => col.notNull())
    .addColumn('model_display_name_snapshot', 'text', (col) => col.notNull())
    .addColumn('external_model_id_snapshot', 'text', (col) => col.notNull())
    .addColumn('price_id_snapshot', 'text')
    .addColumn('input_rate_snapshot', 'text')
    .addColumn('output_rate_snapshot', 'text')
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('response_text', 'text')
    .addColumn('error_category', 'text')
    .addColumn('error_message', 'text')
    .addColumn('provider_http_status', 'integer')
    .addColumn('provider_request_id', 'text')
    .addColumn('ttft_ms', 'integer')
    .addColumn('total_ms', 'integer')
    .addColumn('generation_tps', 'text')
    .addColumn('input_tokens', 'integer')
    .addColumn('output_tokens', 'integer')
    .addColumn('usage_source', 'text', (col) => col.notNull())
    .addColumn('estimated_cost_usd', 'text')
    .addColumn('cost_state', 'text', (col) => col.notNull())
    .addColumn('cost_unavailable_reason', 'text')
    .addColumn('provider_cost', 'text')
    .addColumn('provider_cost_unit', 'text')
    .addColumn('started_at', 'text')
    .addColumn('finished_at', 'text')
    .addColumn('revision', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('created_at', 'text', (col) => col.notNull())
    .addColumn('updated_at', 'text', (col) => col.notNull())
    .addCheckConstraint(
      'benchmark_results_status_check',
      sql`status IN ('pending', 'running', 'streaming', 'succeeded', 'failed', 'timed_out', 'interrupted')`,
    )
    .addCheckConstraint(
      'benchmark_results_error_category_check',
      sql`error_category IS NULL OR error_category IN ('configuration', 'authentication', 'rate_limit', 'timeout', 'network', 'provider', 'invalid_response', 'interrupted', 'unknown')`,
    )
    .addCheckConstraint(
      'benchmark_results_usage_source_check',
      sql`usage_source IN ('provider_reported', 'none')`,
    )
    .addCheckConstraint(
      'benchmark_results_cost_state_check',
      sql`cost_state IN ('calculated', 'unavailable')`,
    )
    .addCheckConstraint(
      'benchmark_results_cost_unavailable_reason_check',
      sql`cost_unavailable_reason IS NULL OR cost_unavailable_reason IN ('missing_price', 'missing_usage', 'no_usage')`,
    )
    .addCheckConstraint(
      'benchmark_results_provider_cost_unit_check',
      sql`provider_cost IS NULL OR provider_cost_unit IN ('usd', 'credits')`,
    )
    .addCheckConstraint('benchmark_results_revision_check', sql`revision >= 0`)
    .execute();

  await db.schema
    .createIndex('benchmark_results_benchmark_model_unique')
    .on('benchmark_results')
    .columns(['benchmark_id', 'model_id'])
    .unique()
    .execute();
  await db.schema
    .createIndex('benchmark_results_benchmark_idx')
    .on('benchmark_results')
    .column('benchmark_id')
    .execute();
  await db.schema
    .createIndex('benchmark_results_model_idx')
    .on('benchmark_results')
    .column('model_id')
    .execute();
  await db.schema
    .createIndex('benchmark_results_status_idx')
    .on('benchmark_results')
    .column('status')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('benchmark_results_status_idx').ifExists().execute();
  await db.schema.dropIndex('benchmark_results_model_idx').ifExists().execute();
  await db.schema.dropIndex('benchmark_results_benchmark_idx').ifExists().execute();
  await db.schema.dropIndex('benchmark_results_benchmark_model_unique').ifExists().execute();
  await db.schema.dropTable('benchmark_results').ifExists().execute();
}
