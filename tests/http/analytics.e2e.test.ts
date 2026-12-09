import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import type { Database } from '../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

interface PerformanceSummaryResource {
  knownCount: number;
  missingCount: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  p50: number | null;
  p95: number | null;
}

interface AnalyticsModelResource {
  modelId: string | null;
  providerId: string | null;
  providerName: string;
  modelDisplayName: string;
  reliability: {
    attempts: number;
    successes: number;
    failures: number;
    successRate: number | null;
    errorRate: number | null;
    timeoutRate: number | null;
    timeoutCount: number;
    rateLimitCount: number;
    interruptedCount: number;
    errorCategoryCounts: Record<string, number>;
  };
  performance: {
    ttft: PerformanceSummaryResource | null;
    totalTime: PerformanceSummaryResource | null;
    generationTps: PerformanceSummaryResource | null;
  } | null;
  usage: {
    inputTokens: { total: number | null; knownCount: number; missingCount: number };
    outputTokens: { total: number | null; knownCount: number; missingCount: number };
  };
  cost: {
    knownCount: number;
    unavailableCount: number;
    total: string | null;
    meanPerSuccessfulResult: string | null;
    successfulKnownCount: number;
  };
}

interface AnalyticsModelsResource {
  filters: { from: string | null; to: string | null; providerId: string | null; modelId: string | null };
  overall: { attempts: number; results: number };
  models: AnalyticsModelResource[];
}

interface AnalyticsSampleRow {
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

const MODEL_ALPHA = 'analytics-e2e-model-alpha';
const MODEL_BETA = 'analytics-e2e-model-beta';
const MODEL_GAMMA = 'analytics-e2e-model-gamma';
const PROVIDER_ONE = 'analytics-e2e-provider-one';
const PROVIDER_TWO = 'analytics-e2e-provider-two';

let db: Kysely<Database>;

async function getModels(query = ''): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/analytics/models${query}`);
}

async function seed(row: AnalyticsSampleRow): Promise<void> {
  await db.insertInto('analytics_samples').values(row).execute();
}

function row(overrides: Partial<AnalyticsSampleRow>): AnalyticsSampleRow {
  return {
    result_id: overrides.result_id ?? crypto.randomUUID(),
    benchmark_id: overrides.benchmark_id ?? `analytics-e2e-benchmark-${crypto.randomUUID()}`,
    benchmark_started_at: overrides.benchmark_started_at ?? '2026-12-02T00:00:00.000Z',
    model_id: overrides.model_id ?? MODEL_ALPHA,
    provider_id: overrides.provider_id ?? PROVIDER_ONE,
    provider_name_snapshot: overrides.provider_name_snapshot ?? 'E2E Provider One',
    model_display_name_snapshot: overrides.model_display_name_snapshot ?? 'Alpha Model',
    status: overrides.status ?? 'succeeded',
    error_category: overrides.error_category ?? null,
    ttft_ms: overrides.ttft_ms ?? null,
    total_ms: overrides.total_ms ?? null,
    generation_tps: overrides.generation_tps ?? null,
    input_tokens: overrides.input_tokens ?? null,
    output_tokens: overrides.output_tokens ?? null,
    estimated_cost_usd: overrides.estimated_cost_usd ?? null,
    cost_state: overrides.cost_state ?? 'unavailable',
    source_revision: overrides.source_revision ?? 3,
    projected_at: overrides.projected_at ?? '2026-12-09T10:00:00.000Z',
  };
}

beforeAll(async () => {
  db = createDatabase({ databasePath: testDatabasePath() });
  await seed(row({
    result_id: 'analytics-e2e-result-a1',
    benchmark_started_at: '2026-12-01T00:00:00.000Z',
    ttft_ms: 100,
    total_ms: 1000,
    generation_tps: '40',
    input_tokens: 10,
    output_tokens: 100,
    estimated_cost_usd: '0.001',
    cost_state: 'calculated',
  }));
  await seed(row({
    result_id: 'analytics-e2e-result-a2',
    benchmark_started_at: '2026-12-02T00:00:00.000Z',
    ttft_ms: 200,
    total_ms: 2000,
    generation_tps: '50',
    input_tokens: 20,
    output_tokens: 200,
    estimated_cost_usd: '0.002',
    cost_state: 'calculated',
  }));
  await seed(row({
    result_id: 'analytics-e2e-result-a3',
    benchmark_started_at: '2026-12-02T00:00:00.000Z',
    status: 'failed',
    error_category: 'rate_limit',
    ttft_ms: 150,
    total_ms: 500,
    input_tokens: 5,
    output_tokens: 50,
  }));
  await seed(row({
    result_id: 'analytics-e2e-result-b1',
    model_id: MODEL_BETA,
    provider_id: PROVIDER_TWO,
    provider_name_snapshot: 'E2E Provider Two',
    model_display_name_snapshot: 'Beta Model',
  }));
  await seed(row({
    result_id: 'analytics-e2e-result-g1',
    model_id: MODEL_GAMMA,
    provider_id: PROVIDER_ONE,
    model_display_name_snapshot: 'Gamma Model',
    status: 'failed',
    error_category: 'network',
  }));
  await seed(row({
    result_id: 'analytics-e2e-result-g2',
    model_id: MODEL_GAMMA,
    provider_id: PROVIDER_ONE,
    model_display_name_snapshot: 'Gamma Model',
    status: 'timed_out',
    error_category: 'timeout',
    benchmark_started_at: '2026-12-03T00:00:00.000Z',
  }));
});

afterAll(async () => {
  await db.destroy();
});

describe('GET /api/analytics/models', () => {
  it('returns normalized filters, overall counts and one aggregate per model in deterministic order', async () => {
    const response = await getModels('?from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z');
    expect(response.status).toBe(200);
    const body = (await response.json()) as AnalyticsModelsResource;

    expect(body.filters).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-04T00:00:00.000Z',
      providerId: null,
      modelId: null,
    });
    expect(body.overall).toEqual({ attempts: 6, results: 6 });
    expect(body.models.map((model) => model.modelDisplayName)).toEqual(['Alpha Model', 'Beta Model', 'Gamma Model']);
    expect(body.models.map((model) => model.modelId)).toEqual([MODEL_ALPHA, MODEL_BETA, MODEL_GAMMA]);
  });

  it('matches the hand-calculated reliability, performance, usage and cost aggregates', async () => {
    const body = (await (await getModels('?from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z')).json()) as AnalyticsModelsResource;
    const alpha = body.models.find((model) => model.modelId === MODEL_ALPHA);
    expect(alpha).toBeDefined();

    expect(alpha?.reliability.attempts).toBe(3);
    expect(alpha?.reliability.successes).toBe(2);
    expect(alpha?.reliability.failures).toBe(1);
    expect(alpha?.reliability.successRate).toBeCloseTo(2 / 3, 10);
    expect(alpha?.reliability.errorRate).toBeCloseTo(1 / 3, 10);
    expect(alpha?.reliability.timeoutRate).toBe(0);
    expect(alpha?.reliability.timeoutCount).toBe(0);
    expect(alpha?.reliability.rateLimitCount).toBe(1);
    expect(alpha?.reliability.interruptedCount).toBe(0);
    expect(alpha?.reliability.errorCategoryCounts).toEqual({
      configuration: 0,
      authentication: 0,
      rate_limit: 1,
      timeout: 0,
      network: 0,
      provider: 0,
      invalid_response: 0,
      interrupted: 0,
      unknown: 0,
    });

    expect(alpha?.performance?.ttft).toEqual({
      knownCount: 2,
      missingCount: 0,
      min: 100,
      max: 200,
      mean: 150,
      p50: 150,
      p95: 195,
    });
    expect(alpha?.performance?.totalTime).toEqual({
      knownCount: 2,
      missingCount: 0,
      min: 1000,
      max: 2000,
      mean: 1500,
      p50: 1500,
      p95: 1950,
    });
    expect(alpha?.performance?.generationTps).toEqual({
      knownCount: 2,
      missingCount: 0,
      min: 40,
      max: 50,
      mean: 45,
      p50: 45,
      p95: 49.5,
    });

    expect(alpha?.usage.inputTokens).toEqual({ total: 35, knownCount: 3, missingCount: 0 });
    expect(alpha?.usage.outputTokens).toEqual({ total: 350, knownCount: 3, missingCount: 0 });

    expect(alpha?.cost).toEqual({
      knownCount: 2,
      unavailableCount: 1,
      total: '0.003',
      meanPerSuccessfulResult: '0.0015',
      successfulKnownCount: 2,
    });
  });

  it('returns reliability data and null performance for a model without successful results', async () => {
    const body = (await (await getModels('?from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z')).json()) as AnalyticsModelsResource;
    const gamma = body.models.find((model) => model.modelId === MODEL_GAMMA);

    expect(gamma?.reliability.attempts).toBe(2);
    expect(gamma?.reliability.successes).toBe(0);
    expect(gamma?.reliability.successRate).toBe(0);
    expect(gamma?.reliability.errorRate).toBe(1);
    expect(gamma?.reliability.timeoutCount).toBe(1);
    expect(gamma?.reliability.errorCategoryCounts.network).toBe(1);
    expect(gamma?.performance).toBeNull();
  });

  it('returns null metric values, not zeros, when nothing was measured', async () => {
    const body = (await (await getModels('?from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z')).json()) as AnalyticsModelsResource;
    const beta = body.models.find((model) => model.modelId === MODEL_BETA);

    expect(beta?.performance?.ttft).toEqual({
      knownCount: 0,
      missingCount: 1,
      min: null,
      max: null,
      mean: null,
      p50: null,
      p95: null,
    });
    expect(beta?.usage.inputTokens).toEqual({ total: null, knownCount: 0, missingCount: 1 });
    expect(beta?.cost).toEqual({
      knownCount: 0,
      unavailableCount: 1,
      total: null,
      meanPerSuccessfulResult: null,
      successfulKnownCount: 0,
    });
  });

  it('treats from as inclusive and to as exclusive at the exact boundary', async () => {
    const singleDay = (await (await getModels('?from=2026-12-01T00:00:00.000Z&to=2026-12-02T00:00:00.000Z')).json()) as AnalyticsModelsResource;
    expect(singleDay.filters).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      providerId: null,
      modelId: null,
    });
    expect(singleDay.overall.attempts).toBe(1);
    expect(singleDay.models.map((model) => model.modelId)).toEqual([MODEL_ALPHA]);
    expect(singleDay.models[0]?.reliability.attempts).toBe(1);
    expect(singleDay.models[0]?.reliability.successes).toBe(1);

    const fromSecondDay = (await (await getModels('?from=2026-12-02T00:00:00.000Z&to=2026-12-04T00:00:00.000Z')).json()) as AnalyticsModelsResource;
    expect(fromSecondDay.overall.attempts).toBe(5);
    expect(fromSecondDay.models.find((model) => model.modelId === MODEL_ALPHA)?.reliability.attempts).toBe(2);
  });

  it('composes the provider and model filters with AND', async () => {
    const composed = (await (await getModels(`?providerId=${PROVIDER_ONE}&modelId=${MODEL_GAMMA}`)).json()) as AnalyticsModelsResource;
    expect(composed.overall.attempts).toBe(2);
    expect(composed.models.map((model) => model.modelId)).toEqual([MODEL_GAMMA]);

    const mismatch = (await (await getModels(`?providerId=${PROVIDER_TWO}&modelId=${MODEL_ALPHA}`)).json()) as AnalyticsModelsResource;
    expect(mismatch.overall.attempts).toBe(0);
    expect(mismatch.models).toEqual([]);
  });

  it('returns an empty collection for unknown provider or model identifiers', async () => {
    const unknownModel = (await (await getModels('?modelId=analytics-e2e-unknown-model')).json()) as AnalyticsModelsResource;
    expect(unknownModel.overall).toEqual({ attempts: 0, results: 0 });
    expect(unknownModel.models).toEqual([]);

    const unknownProvider = (await (await getModels('?providerId=analytics-e2e-unknown-provider')).json()) as AnalyticsModelsResource;
    expect(unknownProvider.overall).toEqual({ attempts: 0, results: 0 });
    expect(unknownProvider.models).toEqual([]);
  });

  it('rejects an inverted range with 422 and field errors', async () => {
    const response = await getModels('?from=2026-12-03T00:00:00.000Z&to=2026-12-02T00:00:00.000Z');
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; fields: Record<string, string>; requestId: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields.from).toBeTruthy();
    expect(body.error.fields.to).toBeTruthy();
    expect(body.error.requestId).toBeTruthy();
  });

  it.each([
    ['?from=not-an-instant', 'from'],
    ['?to=2026-12-32T00:00:00.000Z', 'to'],
    ['?from=2026-12-02', 'from'],
    ['?from=', 'from'],
  ])('rejects the invalid query %s with a 422 field error', async (query, field) => {
    const response = await getModels(query);
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields[field]).toBeTruthy();
  });

  it('never exposes secrets, benchmark text or provider-reported cost', async () => {
    const response = await getModels();
    const text = JSON.stringify(await response.json());
    expect(text).not.toContain('responseText');
    expect(text).not.toContain('providerReportedCost');
    expect(text).not.toContain('providerCost');
    expect(text).not.toContain('sentinel-credential-value');
    expect(text).not.toContain('api_key');
    expect(text).not.toContain('prompt');
  });
});
