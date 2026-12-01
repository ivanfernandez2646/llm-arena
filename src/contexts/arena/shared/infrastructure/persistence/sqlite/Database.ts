export interface ProvidersTable {
  id: string;
  name: string;
  base_url: string;
  protocol: string;
  api_key_env: string;
  send_session_header: 0 | 1;
  active: 0 | 1;
  created_at: string;
  updated_at: string;
}

// Owned by the Kysely migrator; documented in persistence.md §3.7 and never modified by the application.
export interface KyselyMigrationTable {
  name: string;
  executed_at: string | null;
}

export interface Database {
  providers: ProvidersTable;
  kysely_migration: KyselyMigrationTable;
}
