export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  credentialEnvVar: string;
  credentialConfigured: boolean;
  reportsCost: boolean;
  active: boolean;
}

export interface CatalogModel {
  id: string;
  providerId: string;
  displayName: string;
  nativeId: string;
  active: boolean;
}

export interface PriceVersion {
  id: string;
  modelId: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  effectiveFrom: string;
}

export interface Catalog {
  providers: Provider[];
  models: CatalogModel[];
  prices: PriceVersion[];
}

export type ResultStatus = 'queued' | 'running' | 'streaming' | 'succeeded' | 'failed' | 'timed_out' | 'interrupted';
export type BenchmarkStatus = 'running' | 'succeeded' | 'partial' | 'failed' | 'interrupted';
export type ErrorCategory = 'auth' | 'rate_limit' | 'timeout' | 'network' | 'provider' | 'interrupted';
export type Screen = 'benchmark' | 'history' | 'analytics' | 'admin';

export interface ResultError {
  category: ErrorCategory;
  message: string;
}

export interface ModelMetrics {
  ttftMs: number | null;
  totalMs: number | null;
  genTokensPerSecond: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  providerReportedCostUsd: number | null;
}

/** Labels captured when the benchmark ran, so later catalog edits never rewrite history. */
export interface ModelSnapshot {
  providerId: string;
  providerName: string;
  displayName: string;
  nativeId: string;
  priceLabel: string | null;
}

export interface ModelResult {
  id: string;
  modelId: string;
  snapshot: ModelSnapshot;
  status: ResultStatus;
  responseText: string;
  metrics: ModelMetrics;
  error: ResultError | null;
}

export interface BenchmarkSettings {
  timeoutSeconds: number;
  maxOutputTokens: number;
}

export interface Benchmark {
  id: string;
  createdAt: string;
  prompt: string;
  settings: BenchmarkSettings;
  status: BenchmarkStatus;
  results: ModelResult[];
}

export interface BenchmarkSummary {
  id: string;
  promptExcerpt: string;
  status: BenchmarkStatus;
  startedAt: string;
  modelCount: number;
}

export interface RunRequest {
  prompt: string;
  modelIds: string[];
  simulateFailures: boolean;
}
