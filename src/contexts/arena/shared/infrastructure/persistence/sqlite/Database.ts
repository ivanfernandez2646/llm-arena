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

export interface ModelsTable {
  id: string;
  provider_id: string;
  display_name: string;
  external_model_id: string;
  active: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface ModelPricesTable {
  id: string;
  model_id: string;
  input_usd_per_million: string;
  output_usd_per_million: string;
  effective_from: string;
  source_url: string | null;
  note: string | null;
  created_at: string;
}

export interface Database {
  providers: ProvidersTable;
  models: ModelsTable;
  model_prices: ModelPricesTable;
  kysely_migration: KyselyMigrationTable;
}
