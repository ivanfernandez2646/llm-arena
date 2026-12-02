import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// Creates the models table exactly as specified in docs/persistence.md §3.2.
// providers is not altered.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('models')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn(
      'provider_id',
      'text',
      (col) =>
        col
          .notNull()
          .references('providers.id')
          .onDelete('restrict'),
    )
    .addColumn('display_name', 'text', (col) => col.notNull())
    .addColumn('external_model_id', 'text', (col) => col.notNull())
    .addColumn('active', 'integer', (col) => col.notNull().defaultTo(1))
    .addColumn('created_at', 'text', (col) => col.notNull())
    .addColumn('updated_at', 'text', (col) => col.notNull())
    .addCheckConstraint('models_active_check', sql`active IN (0, 1)`)
    .execute();

  await db.schema
    .createIndex('models_provider_external_unique')
    .on('models')
    .columns(['provider_id', 'external_model_id'])
    .unique()
    .execute();
  await db.schema
    .createIndex('models_provider_active_idx')
    .on('models')
    .columns(['provider_id', 'active'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('models_provider_active_idx').ifExists().execute();
  await db.schema.dropIndex('models_provider_external_unique').ifExists().execute();
  await db.schema.dropTable('models').ifExists().execute();
}
