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

export interface BenchmarksTable {
  id: string;
  prompt: string;
  common_settings_json: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  revision: number;
  created_at: string;
}

export interface BenchmarkResultsTable {
  id: string;
  benchmark_id: string;
  model_id: string | null;
  provider_name_snapshot: string;
  provider_protocol_snapshot: string;
  model_display_name_snapshot: string;
  external_model_id_snapshot: string;
  price_id_snapshot: string | null;
  input_rate_snapshot: string | null;
  output_rate_snapshot: string | null;
  status: string;
  response_text: string | null;
  error_category: string | null;
  error_message: string | null;
  provider_http_status: number | null;
  provider_request_id: string | null;
  ttft_ms: number | null;
  total_ms: number | null;
  generation_tps: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  usage_source: 'provider_reported' | 'none';
  estimated_cost_usd: string | null;
  cost_state: string;
  cost_unavailable_reason: string | null;
  provider_cost: string | null;
  provider_cost_unit: 'usd' | 'credits' | null;
  started_at: string | null;
  finished_at: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface AnalyticsSamplesTable {
  result_id: string;
  benchmark_id: string;
  benchmark_started_at: string;
  model_id: string | null;
  provider_id: string | null;
  provider_name_snapshot: string;
  model_display_name_snapshot: string;
  status: string;
  error_category: string | null;
  ttft_ms: number | null;
  total_ms: number | null;
  generation_tps: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost_usd: string | null;
  cost_state: string;
  source_revision: number;
  projected_at: string;
}

export interface Database {
  providers: ProvidersTable;
  models: ModelsTable;
  model_prices: ModelPricesTable;
  benchmarks: BenchmarksTable;
  benchmark_results: BenchmarkResultsTable;
  analytics_samples: AnalyticsSamplesTable;
  kysely_migration: KyselyMigrationTable;
}
