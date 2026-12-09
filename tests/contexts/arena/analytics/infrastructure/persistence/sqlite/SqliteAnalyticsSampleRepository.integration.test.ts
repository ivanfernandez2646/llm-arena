import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { SqliteAnalyticsSampleRepository } from '../../../../../../../src/contexts/arena/analytics/infrastructure/persistence/sqlite/SqliteAnalyticsSampleRepository';
import { AnalyticsSample } from '../../../../../../../src/contexts/arena/analytics/domain/AnalyticsSample';
import type { AnalyticsSamplePrimitives } from '../../../../../../../src/contexts/arena/analytics/domain/AnalyticsSample';
import { AnalyticsFilters } from '../../../../../../../src/contexts/arena/analytics/domain/AnalyticsFilters';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-analytics-repository-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let repository: SqliteAnalyticsSampleRepository;
let databasePath: string;

beforeEach(async () => {
  databasePath = path.join(directory, `${crypto.randomUUID()}.sqlite`);
  db = createDatabase({ databasePath });
  await createMigrator(db).migrateToLatest();
  repository = new SqliteAnalyticsSampleRepository(db);
});

afterEach(async () => {
  await db.destroy();
});

function primitives(overrides: Partial<AnalyticsSamplePrimitives> = {}): AnalyticsSamplePrimitives {
  return {
    resultId: overrides.resultId ?? crypto.randomUUID(),
    benchmarkId: overrides.benchmarkId ?? crypto.randomUUID(),
    benchmarkStartedAt: overrides.benchmarkStartedAt ?? '2026-12-03T10:00:00.000Z',
    modelId: overrides.modelId ?? 'model-alpha',
    providerId: overrides.providerId ?? 'provider-one',
    providerNameSnapshot: overrides.providerNameSnapshot ?? 'Provider One',
    modelDisplayNameSnapshot: overrides.modelDisplayNameSnapshot ?? 'Alpha Model',
    status: overrides.status ?? 'succeeded',
    errorCategory: overrides.errorCategory ?? null,
    ttftMs: overrides.ttftMs ?? 120,
    totalMs: overrides.totalMs ?? 2000,
    generationTps: overrides.generationTps ?? '25',
    inputTokens: overrides.inputTokens ?? 10,
    outputTokens: overrides.outputTokens ?? 50,
    estimatedCostUsd: overrides.estimatedCostUsd ?? '0.0000795',
    costState: overrides.costState ?? 'calculated',
    sourceRevision: overrides.sourceRevision ?? 3,
    projectedAt: overrides.projectedAt ?? '2026-12-03T10:01:00.000Z',
  };
}

describe('SqliteAnalyticsSampleRepository', () => {
  it('creates the table as the sixth recorded migration', async () => {
    const migrations = await db.selectFrom('kysely_migration').select('name').execute();
    expect(migrations.map((row) => row.name)).toEqual([
      '0001_create_providers',
      '0002_create_models',
      '0003_create_model_prices',
      '0004_create_benchmarks',
      '0005_create_benchmark_results',
      '0006_create_analytics_samples',
    ]);
    const tables = await sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'analytics_samples'`.execute(
      db,
    );
    expect(tables.rows).toHaveLength(1);
  });

  it('round-trips a full sample including exact decimal cost strings', async () => {
    const original = AnalyticsSample.fromPrimitives(
      primitives({
        estimatedCostUsd: '0.0000795',
        generationTps: '24.999',
        benchmarkStartedAt: '2026-12-03T10:00:00.000Z',
      }),
    );
    await repository.upsert(original);

    const loaded = await repository.search(
      AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }),
    );
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.toPrimitives()).toEqual(original.toPrimitives());
  });

  it('keeps unknown metrics as null instead of zero', async () => {
    const sparse = AnalyticsSample.fromPrimitives({
      ...primitives(),
      status: 'failed',
      errorCategory: 'rate_limit',
      ttftMs: null,
      totalMs: null,
      generationTps: null,
      inputTokens: null,
      outputTokens: null,
      estimatedCostUsd: null,
      costState: 'unavailable',
    });
    await repository.upsert(sparse);

    const loaded = (
      await repository.search(AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }))
    )[0]?.toPrimitives();
    expect(loaded?.ttftMs).toBeNull();
    expect(loaded?.totalMs).toBeNull();
    expect(loaded?.generationTps).toBeNull();
    expect(loaded?.inputTokens).toBeNull();
    expect(loaded?.outputTokens).toBeNull();
    expect(loaded?.estimatedCostUsd).toBeNull();
    expect(loaded?.costState).toBe('unavailable');
  });

  it('rejects a non-terminal status and an invalid cost state through the CHECK constraints', async () => {
    await expect(
      db.insertInto('analytics_samples').values({ ...toRow(primitives()), status: 'running' }).execute(),
    ).rejects.toThrow(/status/);
    await expect(
      db.insertInto('analytics_samples').values({ ...toRow(primitives()), cost_state: 'estimated' }).execute(),
    ).rejects.toThrow(/cost_state/);
    await expect(
      db.insertInto('analytics_samples').values({ ...toRow(primitives()), error_category: 'exploded' }).execute(),
    ).rejects.toThrow(/error_category/);
  });

  it('ignores an upsert whose source revision is lower than or equal to the stored one', async () => {
    const newer = AnalyticsSample.fromPrimitives(
      primitives({ resultId: 'guard-result', sourceRevision: 5, estimatedCostUsd: '0.001', projectedAt: '2026-12-03T10:02:00.000Z' }),
    );
    await repository.upsert(newer);

    await repository.upsert(
      AnalyticsSample.fromPrimitives(
        primitives({ resultId: 'guard-result', sourceRevision: 5, estimatedCostUsd: '0.002', projectedAt: '2026-12-03T10:03:00.000Z' }),
      ),
    );
    await repository.upsert(
      AnalyticsSample.fromPrimitives(
        primitives({ resultId: 'guard-result', sourceRevision: 2, estimatedCostUsd: '0.003', projectedAt: '2026-12-03T10:04:00.000Z' }),
      ),
    );

    const loaded = (
      await repository.search(AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }))
    )[0]?.toPrimitives();
    expect(loaded?.sourceRevision).toBe(5);
    expect(loaded?.estimatedCostUsd).toBe('0.001');
    expect(loaded?.projectedAt).toBe('2026-12-03T10:02:00.000Z');
  });

  it('replaces the stored sample when a newer revision arrives', async () => {
    await repository.upsert(AnalyticsSample.fromPrimitives(primitives({ resultId: 'replace-result', sourceRevision: 2 })));
    await repository.upsert(
      AnalyticsSample.fromPrimitives({
        ...primitives({ resultId: 'replace-result', sourceRevision: 3 }),
        status: 'interrupted',
        errorCategory: 'interrupted',
        estimatedCostUsd: null,
        costState: 'unavailable',
      }),
    );

    const loaded = (
      await repository.search(AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }))
    )[0]?.toPrimitives();
    expect(loaded?.sourceRevision).toBe(3);
    expect(loaded?.status).toBe('interrupted');
    expect(loaded?.errorCategory).toBe('interrupted');
  });

  it('upserts many samples in one transaction with the same revision guard', async () => {
    const samples = [
      AnalyticsSample.fromPrimitives(primitives({ resultId: 'result-a', sourceRevision: 4 })),
      AnalyticsSample.fromPrimitives(primitives({ resultId: 'result-b', modelId: 'model-beta', sourceRevision: 4 })),
      AnalyticsSample.fromPrimitives({ ...primitives({ resultId: 'result-c', sourceRevision: 4 }), modelId: null, providerId: null }),
    ];
    await repository.upsertMany(samples);
    await repository.upsertMany([
      AnalyticsSample.fromPrimitives(primitives({ resultId: 'result-a', sourceRevision: 4 })),
      AnalyticsSample.fromPrimitives(primitives({ resultId: 'result-b', modelId: 'model-beta', sourceRevision: 2 })),
    ]);

    const loaded = await repository.search(
      AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }),
    );
    expect(loaded).toHaveLength(3);
    const revisions = loaded.map((sample) => sample.toPrimitives().sourceRevision);
    expect(revisions).toEqual([4, 4, 4]);
  });

  describe('search filters', () => {
    beforeEach(async () => {
      const rows = [
        primitives({ resultId: 'row-early-alpha', benchmarkStartedAt: '2026-12-01T00:00:00.000Z' }),
        primitives({ resultId: 'row-late-alpha', benchmarkStartedAt: '2026-12-02T00:00:00.000Z', modelId: 'model-alpha' }),
        primitives({ resultId: 'row-late-beta', benchmarkStartedAt: '2026-12-02T00:00:00.000Z', modelId: 'model-beta', providerId: 'provider-two', providerNameSnapshot: 'Provider Two', modelDisplayNameSnapshot: 'Beta Model' }),
        { ...primitives({ resultId: 'row-orphan', benchmarkStartedAt: '2026-12-02T00:00:00.000Z' }), modelId: null, providerId: null },
      ];
      for (const row of rows) {
        await repository.upsert(AnalyticsSample.fromPrimitives(row));
      }
    });

    it('treats from as inclusive and to as exclusive at the exact boundary', async () => {
      const both = await repository.search(
        AnalyticsFilters.create({
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-02T00:00:00.000Z',
          providerId: null,
          modelId: null,
        }),
      );
      expect(both.map((sample) => sample.toPrimitives().resultId)).toEqual(['row-early-alpha']);

      const upperBound = await repository.search(
        AnalyticsFilters.create({
          from: '2026-12-02T00:00:00.000Z',
          to: '2026-12-03T00:00:00.000Z',
          providerId: null,
          modelId: null,
        }),
      );
      expect(upperBound.map((sample) => sample.toPrimitives().resultId).sort()).toEqual([
        'row-late-alpha',
        'row-late-beta',
        'row-orphan',
      ]);
    });

    it('composes provider and model filters with AND', async () => {
      const composed = await repository.search(
        AnalyticsFilters.create({
          from: null,
          to: null,
          providerId: 'provider-two',
          modelId: 'model-beta',
        }),
      );
      expect(composed.map((sample) => sample.toPrimitives().resultId)).toEqual(['row-late-beta']);

      const mismatch = await repository.search(
        AnalyticsFilters.create({
          from: null,
          to: null,
          providerId: 'provider-two',
          modelId: 'model-alpha',
        }),
      );
      expect(mismatch).toEqual([]);
    });

    it('filters by a single provider or model independently', async () => {
      const providerOne = await repository.search(
        AnalyticsFilters.create({ from: null, to: null, providerId: 'provider-one', modelId: null }),
      );
      expect(providerOne.map((sample) => sample.toPrimitives().resultId).sort()).toEqual([
        'row-early-alpha',
        'row-late-alpha',
      ]);

      const beta = await repository.search(
        AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: 'model-beta' }),
      );
      expect(beta.map((sample) => sample.toPrimitives().resultId)).toEqual(['row-late-beta']);
    });

    it('returns every sample when no filter is set', async () => {
      const all = await repository.search(
        AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }),
      );
      expect(all).toHaveLength(4);
    });
  });

  it('retains committed samples after a close and reopen cycle', async () => {
    await repository.upsert(
      AnalyticsSample.fromPrimitives(primitives({ resultId: 'result-durable', estimatedCostUsd: '0.0000795' })),
    );
    await db.destroy();

    const reopenedDb = createDatabase({ databasePath });
    const reopenedRepository = new SqliteAnalyticsSampleRepository(reopenedDb);
    const loaded = await reopenedRepository.search(
      AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null }),
    );
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.toPrimitives().resultId).toBe('result-durable');
    expect(loaded[0]?.toPrimitives().estimatedCostUsd).toBe('0.0000795');
    await reopenedDb.destroy();
  });
});

function toRow(value: AnalyticsSamplePrimitives): Database['analytics_samples'] {
  return {
    result_id: value.resultId,
    benchmark_id: value.benchmarkId,
    benchmark_started_at: value.benchmarkStartedAt,
    model_id: value.modelId,
    provider_id: value.providerId,
    provider_name_snapshot: value.providerNameSnapshot,
    model_display_name_snapshot: value.modelDisplayNameSnapshot,
    status: value.status,
    error_category: value.errorCategory,
    ttft_ms: value.ttftMs,
    total_ms: value.totalMs,
    generation_tps: value.generationTps,
    input_tokens: value.inputTokens,
    output_tokens: value.outputTokens,
    estimated_cost_usd: value.estimatedCostUsd,
    cost_state: value.costState,
    source_revision: value.sourceRevision,
    projected_at: value.projectedAt,
  };
}
