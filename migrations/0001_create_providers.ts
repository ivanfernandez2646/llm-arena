import type { Kysely } from 'kysely';
import { sql } from 'kysely';

// Creates the providers table exactly as specified in docs/persistence.md §3.1.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('providers')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('name', 'text', (col) => col.notNull())
    .addColumn('base_url', 'text', (col) => col.notNull())
    .addColumn('protocol', 'text', (col) => col.notNull())
    .addColumn('api_key_env', 'text', (col) => col.notNull())
    .addColumn('send_session_header', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('active', 'integer', (col) => col.notNull().defaultTo(1))
    .addColumn('created_at', 'text', (col) => col.notNull())
    .addColumn('updated_at', 'text', (col) => col.notNull())
    .addCheckConstraint('providers_protocol_check', sql`protocol = 'openai_chat_completions'`)
    .addCheckConstraint(
      'providers_send_session_header_check',
      sql`send_session_header IN (0, 1)`,
    )
    .addCheckConstraint('providers_active_check', sql`active IN (0, 1)`)
    .execute();

  await sql`CREATE UNIQUE INDEX providers_name_unique ON providers (name COLLATE NOCASE)`.execute(db);
  await db.schema.createIndex('providers_active_idx').on('providers').column('active').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex('providers_active_idx').ifExists().execute();
  await db.schema.dropIndex('providers_name_unique').ifExists().execute();
  await db.schema.dropTable('providers').ifExists().execute();
}
