import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { SqliteTerminalBenchmarkSampleQuery } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteTerminalBenchmarkSampleQuery';
import { TerminalBenchmarkSamplesFinder } from '../../../../../../src/contexts/arena/benchmarking/application/find/TerminalBenchmarkSamplesFinder';
import { SqliteBenchmarkRepository } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository';
import { SqliteAnalyticsSampleRepository } from '../../../../../../src/contexts/arena/analytics/infrastructure/persistence/sqlite/SqliteAnalyticsSampleRepository';
import { AnalyticsProjectionRebuilder } from '../../../../../../src/contexts/arena/analytics/application/rebuild/AnalyticsProjectionRebuilder';
import { ModelAggregatesSearcher } from '../../../../../../src/contexts/arena/analytics/application/search/ModelAggregatesSearcher';
import { ClockMock } from '../../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { AnalyticsSample } from '../../../../../../src/contexts/arena/analytics/domain/AnalyticsSample';
import { AnalyticsFilters } from '../../../../../../src/contexts/arena/analytics/domain/AnalyticsFilters';
import { CommonSettings } from '../../../../../../src/contexts/arena/benchmarking/domain/CommonSettings';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-analytics-rebuild-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let databasePath: string;

const PROJECTED_AT = '2026-12-09T12:00:00.000Z';
const RECOVERED_AT = '2026-12-09T11:59:00.000Z';
const STARTED_AT = '2026-12-03T10:00:00.000Z';

beforeEach(async () => {
  databasePath = path.join(directory, `${crypto.randomUUID()}.sqlite`);
  db = createDatabase({ databasePath });
  await createMigrator(db).migrateToLatest();
});

afterEach(async () => {
  await db.destroy();
});

interface RebuildFixture {
  rebuilder: AnalyticsProjectionRebuilder;
  repository: SqliteAnalyticsSampleRepository;
  loggedErrors: string[];
  loggedInfos: string[];
}

function createRebuilder(): RebuildFixture {
  const repository = new SqliteAnalyticsSampleRepository(db);
  const loggedErrors: string[] = [];
  const loggedInfos: string[] = [];
  const rebuilder = new AnalyticsProjectionRebuilder({
    finder: new TerminalBenchmarkSamplesFinder(new SqliteTerminalBenchmarkSampleQuery(db)),
    repository,
    clock: new ClockMock(PROJECTED_AT),
    logger: {
      info: (message: string) => loggedInfos.push(message),
      error: (message: string) => loggedErrors.push(message),
    },
  });
  return { rebuilder, repository, loggedErrors, loggedInfos };
}

async function insertProvider(id: string, name: string): Promise<void> {
  await db
    .insertInto('providers')
    .values({
      id,
      name,
      base_url: 'https://openrouter.ai/api/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'REBUILD_FIXTURE_KEY',
      send_session_header: 0,
      active: 1,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();
}

async function insertModel(id: string, providerId: string, displayName: string): Promise<void> {
  await db
    .insertInto('models')
    .values({
      id,
      provider_id: providerId,
      display_name: displayName,
      external_model_id: `rebuild-${id}`,
      active: 1,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();
}

async function insertBenchmark(id: string, status: string, revision: number): Promise<void> {
  await db
    .insertInto('benchmarks')
    .values({
      id,
      prompt: 'Rebuild fixture prompt',
      common_settings_json: JSON.stringify(CommonSettings.default().primitives),
      status,
      started_at: STARTED_AT,
      finished_at: null,
      revision,
      created_at: STARTED_AT,
    })
    .execute();
}

async function insertResult(options: {
  id: string;
  benchmarkId: string;
  modelId: string | null;
  status: string;
  revision: number;
  errorCategory?: string | null;
  ttftMs?: number | null;
  totalMs?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCostUsd?: string | null;
  costState?: string;
}): Promise<void> {
  await db
    .insertInto('benchmark_results')
    .values({
      id: options.id,
      benchmark_id: options.benchmarkId,
      model_id: options.modelId,
      provider_name_snapshot: 'Rebuild Provider',
      provider_protocol_snapshot: 'openai_chat_completions',
      model_display_name_snapshot: 'Rebuild Model',
      external_model_id_snapshot: 'rebuild-model',
      price_id_snapshot: null,
      input_rate_snapshot: null,
      output_rate_snapshot: null,
      status: options.status,
      response_text: options.status === 'succeeded' ? 'Paris' : 'Partial text kept',
      error_category: options.errorCategory ?? null,
      error_message: null,
      provider_http_status: null,
      provider_request_id: null,
      ttft_ms: options.ttftMs ?? null,
      total_ms: options.totalMs ?? null,
      generation_tps: null,
      input_tokens: options.inputTokens ?? null,
      output_tokens: options.outputTokens ?? null,
      usage_source: (options.inputTokens === undefined && options.outputTokens === undefined) ? 'none' : 'provider_reported',
      estimated_cost_usd: options.estimatedCostUsd ?? null,
      cost_state: options.costState ?? 'unavailable',
      cost_unavailable_reason: options.costState === 'calculated' ? null : 'missing_price',
      provider_cost: null,
      provider_cost_unit: null,
      started_at: options.status === 'pending' ? null : STARTED_AT,
      finished_at: null,
      revision: options.revision,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();
}

describe('AnalyticsProjectionRebuilder', () => {
  it('projects missing terminal samples deriving the provider reference from the model', async () => {
    const providerId = 'rebuild-provider-1';
    const modelOne = 'rebuild-model-1';
    const modelTwo = 'rebuild-model-2';
    await insertProvider(providerId, 'Rebuild Provider');
    await insertModel(modelOne, providerId, 'Alpha Model');
    await insertModel(modelTwo, providerId, 'Beta Model');
    const benchmarkId = 'rebuild-benchmark-1';
    await insertBenchmark(benchmarkId, 'partial_failure', 1);
    await insertResult({
      id: 'rebuild-result-1',
      benchmarkId,
      modelId: modelOne,
      status: 'succeeded',
      revision: 3,
      ttftMs: 120,
      totalMs: 2000,
      inputTokens: 10,
      outputTokens: 50,
      estimatedCostUsd: '0.0000795',
      costState: 'calculated',
    });
    await insertResult({
      id: 'rebuild-result-2',
      benchmarkId,
      modelId: modelTwo,
      status: 'failed',
      revision: 2,
      errorCategory: 'rate_limit',
      totalMs: 500,
    });

    const { rebuilder, repository, loggedInfos } = createRebuilder();
    await rebuilder.execute();

    const samples = await repository.search(
      AnalyticsFilters.create({
        from: null,
        to: null,
        providerId: null,
        modelId: null,
      }),
    );
    expect(samples).toHaveLength(2);
    const projected = new Map(samples.map((sample) => [sample.toPrimitives().resultId, sample.toPrimitives()]));
    const first = projected.get('rebuild-result-1');
    expect(first?.status).toBe('succeeded');
    expect(first?.modelId).toBe(modelOne);
    expect(first?.providerId).toBe(providerId);
    expect(first?.benchmarkStartedAt).toBe(STARTED_AT);
    expect(first?.ttftMs).toBe(120);
    expect(first?.estimatedCostUsd).toBe('0.0000795');
    expect(first?.costState).toBe('calculated');
    expect(first?.sourceRevision).toBe(3);
    expect(first?.projectedAt).toBe(PROJECTED_AT);
    const second = projected.get('rebuild-result-2');
    expect(second?.status).toBe('failed');
    expect(second?.errorCategory).toBe('rate_limit');
    expect(second?.estimatedCostUsd).toBeNull();
    expect(loggedInfos).toHaveLength(1);
    expect(loggedInfos[0]).toContain('analytics projection rebuilt');

    const sampleKeys = Object.keys(first ?? {});
    expect(sampleKeys).not.toContain('responseText');
    expect(sampleKeys).not.toContain('errorMessage');
    expect(JSON.stringify(samples.map((sample) => sample.toPrimitives()))).not.toContain('Paris');
  });

  it('updates an existing sample only when the result revision is newer', async () => {
    const providerId = 'rebuild-provider-2';
    await insertProvider(providerId, 'Rebuild Provider');
    const benchmarkId = 'rebuild-benchmark-2';
    await insertBenchmark(benchmarkId, 'partial_failure', 1);
    await insertResult({ id: 'rebuild-result-stale', benchmarkId, modelId: null, status: 'failed', revision: 3 });
    await insertResult({ id: 'rebuild-result-fresh', benchmarkId, modelId: null, status: 'timed_out', revision: 4 });

    const { rebuilder, repository } = createRebuilder();
    await repository.upsert(
      AnalyticsSample.fromPrimitives({
        resultId: 'rebuild-result-stale',
        benchmarkId,
        benchmarkStartedAt: STARTED_AT,
        modelId: null,
        providerId: null,
        providerNameSnapshot: 'Rebuild Provider',
        modelDisplayNameSnapshot: 'Rebuild Model',
        status: 'failed',
        errorCategory: null,
        ttftMs: 999,
        totalMs: 999,
        generationTps: null,
        inputTokens: 999,
        outputTokens: 999,
        estimatedCostUsd: null,
        costState: 'unavailable',
        sourceRevision: 5,
        projectedAt: '2026-12-09T10:00:00.000Z',
      }),
    );
    await repository.upsert(
      AnalyticsSample.fromPrimitives({
        resultId: 'rebuild-result-fresh',
        benchmarkId,
        benchmarkStartedAt: STARTED_AT,
        modelId: null,
        providerId: null,
        providerNameSnapshot: 'Rebuild Provider',
        modelDisplayNameSnapshot: 'Rebuild Model',
        status: 'timed_out',
        errorCategory: null,
        ttftMs: null,
        totalMs: null,
        generationTps: null,
        inputTokens: null,
        outputTokens: null,
        estimatedCostUsd: null,
        costState: 'unavailable',
        sourceRevision: 2,
        projectedAt: '2026-12-09T10:00:00.000Z',
      }),
    );

    await rebuilder.execute();

    const samples = await repository.search(
      AnalyticsFilters.create({
        from: null,
        to: null,
        providerId: null,
        modelId: null,
      }),
    );
    const projected = new Map(samples.map((sample) => [sample.toPrimitives().resultId, sample.toPrimitives()]));
    expect(projected.get('rebuild-result-stale')?.sourceRevision).toBe(5);
    expect(projected.get('rebuild-result-stale')?.ttftMs).toBe(999);
    expect(projected.get('rebuild-result-fresh')?.sourceRevision).toBe(4);
    expect(projected.get('rebuild-result-fresh')?.ttftMs).toBeNull();
  });

  it('keeps the same row count when reconciliation runs twice', async () => {
    const benchmarkId = 'rebuild-benchmark-3';
    await insertBenchmark(benchmarkId, 'succeeded', 1);
    await insertResult({ id: 'rebuild-result-once', benchmarkId, modelId: null, status: 'succeeded', revision: 2, ttftMs: 100, totalMs: 1000 });

    const { rebuilder, repository } = createRebuilder();
    await rebuilder.execute();
    const filters = AnalyticsFilters.create({
      from: null,
      to: null,
      providerId: null,
      modelId: null,
    });
    const afterFirst = await repository.search(filters);
    await rebuilder.execute();
    const afterSecond = await repository.search(filters);

    expect(afterFirst).toHaveLength(1);
    expect(afterSecond).toHaveLength(1);
    expect(afterSecond[0]?.toPrimitives().projectedAt).toBe(PROJECTED_AT);
  });

  it('projects interrupted results recovered at startup with their preserved partial metrics', async () => {
    const benchmarkId = 'rebuild-benchmark-4';
    await insertBenchmark(benchmarkId, 'interrupted', 1);
    await insertResult({
      id: 'c0000000-0000-4000-8000-000000000001',
      benchmarkId,
      modelId: null,
      status: 'streaming',
      revision: 2,
      ttftMs: 150,
      inputTokens: 8,
    });

    const benchmarkRepository = new SqliteBenchmarkRepository(db);
    const nonTerminalIds = await benchmarkRepository.findNonTerminalResultIds();
    await benchmarkRepository.reconcileInterrupted(nonTerminalIds, RECOVERED_AT);

    const { rebuilder, repository } = createRebuilder();
    await rebuilder.execute();

    const filters = AnalyticsFilters.create({
      from: null,
      to: null,
      providerId: null,
      modelId: null,
    });
    const samples = await repository.search(filters);
    expect(samples).toHaveLength(1);
    const projected = samples[0]?.toPrimitives();
    expect(projected?.status).toBe('interrupted');
    expect(projected?.errorCategory).toBe('interrupted');
    expect(projected?.ttftMs).toBe(150);
    expect(projected?.inputTokens).toBe(8);
    expect(projected?.sourceRevision).toBe(3);
    expect(await benchmarkRepository.findNonTerminalResultIds()).toEqual([]);
  });

  it('keeps a sample with a null model reference in the projection and the overall counts', async () => {
    const benchmarkId = 'rebuild-benchmark-5';
    await insertBenchmark(benchmarkId, 'failed', 1);
    await insertResult({ id: 'rebuild-result-orphan', benchmarkId, modelId: null, status: 'failed', revision: 1 });

    const { rebuilder, repository } = createRebuilder();
    await rebuilder.execute();

    const searcher = new ModelAggregatesSearcher(repository);
    const result = await searcher.execute({});
    expect(result.overall).toEqual({ attempts: 1, results: 1 });
    expect(result.models).toEqual([]);
  });

  it('logs the failure and never rejects when the finder fails', async () => {
    const repository = new SqliteAnalyticsSampleRepository(db);
    const loggedErrors: string[] = [];
    const failingFinder = {
      execute: () => Promise.reject(new Error('benchmarking query unavailable')),
    };
    const rebuilder = new AnalyticsProjectionRebuilder({
      finder: failingFinder as unknown as TerminalBenchmarkSamplesFinder,
      repository,
      clock: new ClockMock(PROJECTED_AT),
      logger: {
        info: () => undefined,
        error: (message: string) => loggedErrors.push(message),
      },
    });

    await expect(rebuilder.execute()).resolves.toBeUndefined();
    expect(loggedErrors).toHaveLength(1);
    expect(loggedErrors[0]).toContain('analytics projection rebuild failed');
  });
});
