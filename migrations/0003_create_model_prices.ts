import type { Kysely } from 'kysely';

// Creates the model_prices table exactly as specified in docs/persistence.md §3.3.
// Rows are immutable: there is no updated_at and no API update or delete path.
// No uniqueness constraint on (model_id, effective_from): duplicates are resolved
// by the documented tie-break (created_at, then id), not rejected.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('model_prices')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn(
      'model_id',
      'text',
      (col) =>
        col
          .notNull()
          .references('models.id')
          .onDelete('restrict'),
    )
    .addColumn('input_usd_per_million', 'text', (col) => col.notNull())
    .addColumn('output_usd_per_million', 'text', (col) => col.notNull())
    .addColumn('effective_from', 'text', (col) => col.notNull())
    .addColumn('source_url', 'text')
    .addColumn('note', 'text')
    .addColumn('created_at', 'text', (col) => col.notNull())
    .execute();

  await db.schema
    .createIndex('model_prices_model_effective_idx')
    .on('model_prices')
    .columns(['model_id'])
    .column('effective_from', 'desc')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('model_prices_model_effective_idx').ifExists().execute();
  await db.schema.dropTable('model_prices').ifExists().execute();
}
