import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { SqliteBenchmarkRepository } from '../../../../../../../src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository';
import { Benchmark } from '../../../../../../../src/contexts/arena/benchmarking/domain/Benchmark';
import { BenchmarkId } from '../../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkId';
import { BenchmarkResult } from '../../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResult';
import { BenchmarkResultId } from '../../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultId';
import { CatalogSnapshot } from '../../../../../../../src/contexts/arena/benchmarking/domain/CatalogSnapshot';
import { CommonSettings } from '../../../../../../../src/contexts/arena/benchmarking/domain/CommonSettings';
import { CostValue } from '../../../../../../../src/contexts/arena/shared/domain/CostValue';
import { GenerationThroughput } from '../../../../../../../src/contexts/arena/benchmarking/domain/GenerationThroughput';
import { PriceSnapshot } from '../../../../../../../src/contexts/arena/benchmarking/domain/PriceSnapshot';
import { Prompt } from '../../../../../../../src/contexts/arena/benchmarking/domain/Prompt';
import { ProviderReportedCost } from '../../../../../../../src/contexts/arena/benchmarking/domain/ProviderReportedCost';
import { Ttft } from '../../../../../../../src/contexts/arena/benchmarking/domain/Ttft';
import { TokenUsage } from '../../../../../../../src/contexts/arena/benchmarking/domain/TokenUsage';
import { TotalTime } from '../../../../../../../src/contexts/arena/benchmarking/domain/TotalTime';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-benchmark-repository-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let repository: SqliteBenchmarkRepository;
let modelId: string;
let providerId: string;
let databasePath: string;

const STARTED_AT = '2026-12-03T10:00:00.000Z';
const UPDATED_AT = '2026-12-03T10:00:01.000Z';
const FINISHED_AT = '2026-12-03T10:00:02.000Z';

beforeEach(async () => {
  databasePath = path.join(directory, `${crypto.randomUUID()}.sqlite`);
  db = createDatabase({ databasePath });
  await createMigrator(db).migrateToLatest();
  repository = new SqliteBenchmarkRepository(db);

  providerId = crypto.randomUUID();
  await db
    .insertInto('providers')
    .values({
      id: providerId,
      name: 'Benchmark Fixture Host',
      base_url: 'https://openrouter.ai/api/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'OPENROUTER_API_KEY',
      send_session_header: 0,
      active: 1,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();

  modelId = crypto.randomUUID();
  await db
    .insertInto('models')
    .values({
      id: modelId,
      provider_id: providerId,
      display_name: 'GPT mini',
      external_model_id: 'gpt-5-mini',
      active: 1,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();
});

afterEach(async () => {
  await db.destroy();
});

async function insertModel(externalModelId: string): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .insertInto('models')
    .values({
      id,
      provider_id: providerId,
      display_name: `Model ${externalModelId}`,
      external_model_id: externalModelId,
      active: 1,
      created_at: STARTED_AT,
      updated_at: STARTED_AT,
    })
    .execute();
  return id;
}

function createBenchmarkFixture(options: {
  priceSnapshot?: PriceSnapshot;
  benchmarkId?: string;
  resultId?: string;
  modelIds?: string[];
} = {}): { benchmark: Benchmark; result: BenchmarkResult; results: BenchmarkResult[] } {
  const benchmarkId = options.benchmarkId ?? crypto.randomUUID();
  const resultId = options.resultId ?? crypto.randomUUID();
  const benchmark = Benchmark.create({
    id: BenchmarkId.fromValue(benchmarkId),
    prompt: Prompt.fromValue('What is the capital of France?'),
    commonSettings: CommonSettings.default(),
    startedAt: STARTED_AT,
    createdAt: STARTED_AT,
  });
  const modelIds = options.modelIds ?? [modelId];
  const results: BenchmarkResult[] = modelIds.map((resultModelId, index) => {
    const result = BenchmarkResult.create({
      id: index === 0 ? BenchmarkResultId.fromValue(resultId) : BenchmarkResultId.fromValue(crypto.randomUUID()),
      benchmarkId,
      modelId: resultModelId,
      catalogSnapshot: CatalogSnapshot.fromPrimitives({
        providerName: 'Benchmark Fixture Host',
        providerProtocol: 'openai_chat_completions',
        modelDisplayName: 'GPT mini',
        externalModelId: 'gpt-5-mini',
      }),
      priceSnapshot: options.priceSnapshot ?? PriceSnapshot.none(),
      createdAt: STARTED_AT,
    });
    benchmark.recordAttempt(result);
    return result;
  });
  return { benchmark, result: results[0] as BenchmarkResult, results };
}

function succeed(result: BenchmarkResult): BenchmarkResult {
  return result
    .markRunning(STARTED_AT, UPDATED_AT)
    .markStreaming(UPDATED_AT)
    .markSucceeded(
      {
        responseText: 'Paris',
        ttft: Ttft.fromValue(120),
        totalTime: TotalTime.fromValue(2000),
        throughput: GenerationThroughput.fromValue(25),
        usage: TokenUsage.reported(10, 50),
        cost: CostValue.calculated('0.0000795'),
        providerCost: ProviderReportedCost.fromValue('0.00012', 'credits'),
        finishedAt: FINISHED_AT,
      },
      UPDATED_AT,
    );
}

describe('SqliteBenchmarkRepository', () => {
  it('persists a benchmark and its pending result in one atomic creation', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);

    const loaded = await repository.find(benchmark.id);
    expect(loaded).not.toBeNull();
    const primitives = loaded?.toPrimitives();
    expect(primitives?.status).toBe('running');
    expect(primitives?.prompt).toBe('What is the capital of France?');
    expect(primitives?.commonSettings).toEqual(CommonSettings.default().primitives);
    expect(primitives?.results).toHaveLength(1);
    expect(primitives?.results[0]?.status).toBe('pending');
    expect(primitives?.results[0]?.id).toBe(result.toPrimitives().id);
  });

  it('rolls back the whole creation when the result insert fails, leaving no partial row', async () => {
    const { benchmark } = createBenchmarkFixture();
    await repository.create(benchmark);

    const duplicateId = benchmark.toPrimitives().id;
    const duplicate = createBenchmarkFixture({ benchmarkId: duplicateId, resultId: crypto.randomUUID() });
    await expect(repository.create(duplicate.benchmark)).rejects.toThrow();

    const benchmarkRow = await db
      .selectFrom('benchmarks')
      .selectAll()
      .where('id', '=', duplicateId)
      .execute();
    expect(benchmarkRow).toHaveLength(1);
    const results = await db
      .selectFrom('benchmark_results')
      .selectAll()
      .where('benchmark_id', '=', duplicateId)
      .execute();
    expect(results).toHaveLength(1);
  });

  it('round-trips snapshots and a completed result with every metric', async () => {
    const priceSnapshot = PriceSnapshot.fromPrimitives({
      priceId: crypto.randomUUID(),
      inputRate: '0.5',
      outputRate: '1.5',
    });
    const { benchmark, result } = createBenchmarkFixture({ priceSnapshot });
    await repository.create(benchmark);

    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    const finished = benchmark.finalize(FINISHED_AT);
    await repository.saveTerminalResult(terminal, finished);

    const loaded = await repository.find(benchmark.id);
    const loadedResult = loaded?.toPrimitives().results[0];
    expect(loadedResult?.status).toBe('succeeded');
    expect(loadedResult?.responseText).toBe('Paris');
    expect(loadedResult?.ttftMs).toBe(120);
    expect(loadedResult?.totalMs).toBe(2000);
    expect(loadedResult?.generationTps).toBe('25');
    expect(loadedResult?.inputTokens).toBe(10);
    expect(loadedResult?.outputTokens).toBe(50);
    expect(loadedResult?.usageSource).toBe('provider_reported');
    expect(loadedResult?.estimatedCostUsd).toBe('0.0000795');
    expect(loadedResult?.costState).toBe('calculated');
    expect(loadedResult?.providerCost).toBe('0.00012');
    expect(loadedResult?.providerCostUnit).toBe('credits');
    expect(loadedResult?.priceIdSnapshot).toBe(priceSnapshot.primitives.priceId);
    expect(loadedResult?.inputRateSnapshot).toBe('0.5');
    expect(loadedResult?.outputRateSnapshot).toBe('1.5');
    expect(loaded?.statusValue).toBe('succeeded');
    expect(loaded?.toPrimitives().finishedAt).toBe(FINISHED_AT);
  });

  it('increases result and benchmark revisions monotonically across checkpoints', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);

    const running = result.markRunning(STARTED_AT, UPDATED_AT);
    await repository.saveResultCheckpoint(running);
    const streaming = running.markStreaming(UPDATED_AT);
    await repository.saveResultCheckpoint(streaming);
    const withText = streaming.recordPartialText('Par', UPDATED_AT);
    await repository.saveResultCheckpoint(withText);
    const terminal = withText.markSucceeded(
      {
        responseText: 'Paris',
        ttft: Ttft.fromValue(120),
        totalTime: TotalTime.fromValue(2000),
        throughput: GenerationThroughput.fromValue(25),
        usage: TokenUsage.reported(10, 50),
        cost: CostValue.calculated('0.0000795'),
        providerCost: null,
        finishedAt: FINISHED_AT,
      },
      UPDATED_AT,
    );
    benchmark.replaceResult(terminal);
    await repository.saveTerminalResult(terminal, benchmark.finalize(FINISHED_AT));

    const row = await db
      .selectFrom('benchmark_results')
      .select(['status', 'revision', 'response_text'])
      .where('id', '=', terminal.toPrimitives().id)
      .executeTakeFirst();
    expect(row?.status).toBe('succeeded');
    expect(row?.revision).toBe(4);
    expect(row?.response_text).toBe('Paris');

    const benchmarkRow = await db
      .selectFrom('benchmarks')
      .select(['status', 'revision', 'finished_at'])
      .where('id', '=', benchmark.toPrimitives().id)
      .executeTakeFirst();
    expect(benchmarkRow?.status).toBe('succeeded');
    expect(benchmarkRow?.revision).toBe(1);
    expect(benchmarkRow?.finished_at).toBe(FINISHED_AT);
  });

  it('treats a duplicate terminal write as a no-op without emitting a second revision', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);

    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    const finishedBenchmark = benchmark.finalize(FINISHED_AT);
    await repository.saveTerminalResult(terminal, finishedBenchmark);
    await repository.saveTerminalResult(terminal, finishedBenchmark);

    const resultRow = await db
      .selectFrom('benchmark_results')
      .select(['status', 'revision'])
      .where('id', '=', terminal.toPrimitives().id)
      .executeTakeFirst();
    expect(resultRow?.status).toBe('succeeded');
    expect(resultRow?.revision).toBe(3);

    const benchmarkRow = await db
      .selectFrom('benchmarks')
      .select(['status', 'revision'])
      .where('id', '=', benchmark.toPrimitives().id)
      .executeTakeFirst();
    expect(benchmarkRow?.status).toBe('succeeded');
    expect(benchmarkRow?.revision).toBe(1);
  });

  it('keeps snapshots unchanged after catalog and price edits', async () => {
    const priceSnapshot = PriceSnapshot.fromPrimitives({
      priceId: crypto.randomUUID(),
      inputRate: '0.5',
      outputRate: '1.5',
    });
    const { benchmark } = createBenchmarkFixture({ priceSnapshot });
    await repository.create(benchmark);

    await db
      .updateTable('models')
      .set({ display_name: 'Renamed after the run', external_model_id: 'renamed-latest' })
      .where('id', '=', modelId)
      .execute();
    await db.insertInto('model_prices').values({
      id: crypto.randomUUID(),
      model_id: modelId,
      input_usd_per_million: '9',
      output_usd_per_million: '9',
      effective_from: STARTED_AT,
      source_url: null,
      note: null,
      created_at: STARTED_AT,
    }).execute();

    const loaded = await repository.find(benchmark.id);
    const loadedResult = loaded?.toPrimitives().results[0];
    expect(loadedResult?.modelDisplayNameSnapshot).toBe('GPT mini');
    expect(loadedResult?.externalModelIdSnapshot).toBe('gpt-5-mini');
    expect(loadedResult?.inputRateSnapshot).toBe('0.5');
    expect(loadedResult?.outputRateSnapshot).toBe('1.5');
    expect(loadedResult?.priceIdSnapshot).toBe(priceSnapshot.primitives.priceId);
  });

  it('keeps a result cost-unavailable when no price applied at start, even if a price is added later', async () => {
    const { benchmark, result } = createBenchmarkFixture({ priceSnapshot: PriceSnapshot.none() });
    await repository.create(benchmark);

    const terminal = result.markRunning(STARTED_AT, UPDATED_AT).markSucceeded(
      {
        responseText: 'Paris',
        ttft: Ttft.fromValue(120),
        totalTime: TotalTime.fromValue(2000),
        throughput: null,
        usage: TokenUsage.reported(10, 50),
        cost: CostValue.unavailable('missing_price'),
        providerCost: null,
        finishedAt: FINISHED_AT,
      },
      UPDATED_AT,
    );
    benchmark.replaceResult(terminal);
    await repository.saveTerminalResult(terminal, benchmark.finalize(FINISHED_AT));

    const row = await db
      .selectFrom('benchmark_results')
      .select(['cost_state', 'cost_unavailable_reason', 'estimated_cost_usd'])
      .where('id', '=', terminal.toPrimitives().id)
      .executeTakeFirst();
    expect(row?.cost_state).toBe('unavailable');
    expect(row?.cost_unavailable_reason).toBe('missing_price');
    expect(row?.estimated_cost_usd).toBeNull();
  });

  it('enforces the status, revision and provider-cost-unit constraints', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);

    await expect(
      db
        .insertInto('benchmark_results')
        .values({
          id: crypto.randomUUID(),
          benchmark_id: benchmark.toPrimitives().id,
          model_id: null,
          provider_name_snapshot: 'X',
          provider_protocol_snapshot: 'openai_chat_completions',
          model_display_name_snapshot: 'X',
          external_model_id_snapshot: 'x',
          price_id_snapshot: null,
          input_rate_snapshot: null,
          output_rate_snapshot: null,
          status: 'delivered',
          response_text: null,
          error_category: null,
          error_message: null,
          provider_http_status: null,
          provider_request_id: null,
          ttft_ms: null,
          total_ms: null,
          generation_tps: null,
          input_tokens: null,
          output_tokens: null,
          usage_source: 'none',
          estimated_cost_usd: null,
          cost_state: 'unavailable',
          cost_unavailable_reason: null,
          provider_cost: null,
          provider_cost_unit: null,
          started_at: null,
          finished_at: null,
          revision: 0,
          created_at: STARTED_AT,
          updated_at: STARTED_AT,
        })
        .execute(),
    ).rejects.toThrow(/status/);

    await expect(
      db
        .updateTable('benchmark_results')
        .set({ revision: -1 })
        .where('id', '=', result.toPrimitives().id)
        .execute(),
    ).rejects.toThrow(/revision/);

    await expect(
      db
        .updateTable('benchmark_results')
        .set({ provider_cost: '0.01', provider_cost_unit: 'euros' as never })
        .where('id', '=', result.toPrimitives().id)
        .execute(),
    ).rejects.toThrow(/provider_cost_unit/);
  });

  it('prevents two results for the same model in one benchmark and benchmark deletion', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);

    await expect(
      db
        .insertInto('benchmark_results')
        .values({
          id: crypto.randomUUID(),
          benchmark_id: benchmark.toPrimitives().id,
          model_id: modelId,
          provider_name_snapshot: 'X',
          provider_protocol_snapshot: 'openai_chat_completions',
          model_display_name_snapshot: 'X',
          external_model_id_snapshot: 'x',
          price_id_snapshot: null,
          input_rate_snapshot: null,
          output_rate_snapshot: null,
          status: 'pending',
          response_text: null,
          error_category: null,
          error_message: null,
          provider_http_status: null,
          provider_request_id: null,
          ttft_ms: null,
          total_ms: null,
          generation_tps: null,
          input_tokens: null,
          output_tokens: null,
          usage_source: 'none',
          estimated_cost_usd: null,
          cost_state: 'unavailable',
          cost_unavailable_reason: null,
          provider_cost: null,
          provider_cost_unit: null,
          started_at: null,
          finished_at: null,
          revision: 0,
          created_at: STARTED_AT,
          updated_at: STARTED_AT,
        })
        .execute(),
    ).rejects.toThrow(/UNIQUE/);

    await expect(
      db.deleteFrom('benchmarks').where('id', '=', benchmark.toPrimitives().id).execute(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('survives a close/reopen cycle with committed terminal data', async () => {
    const { benchmark, result } = createBenchmarkFixture();
    await repository.create(benchmark);
    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    await repository.saveTerminalResult(terminal, benchmark.finalize(FINISHED_AT));
    await db.destroy();

    const reopenedDb = createDatabase({ databasePath });
    const reopenedRepository = new SqliteBenchmarkRepository(reopenedDb);
    const loaded = await reopenedRepository.find(benchmark.id);
    expect(loaded?.statusValue).toBe('succeeded');
    expect(loaded?.toPrimitives().results[0]?.responseText).toBe('Paris');
    expect(loaded?.toPrimitives().results[0]?.revision).toBe(3);
    await reopenedDb.destroy();
  });

  it('persists one pending result per selected model in the single atomic creation', async () => {
    const extraModels = [await insertModel('bench-model-b'), await insertModel('bench-model-c')];
    const { benchmark, results } = createBenchmarkFixture({ modelIds: [modelId, ...extraModels] });
    await repository.create(benchmark);

    const loaded = await repository.find(benchmark.id);
    const primitives = loaded?.toPrimitives();
    expect(primitives?.results).toHaveLength(3);
    for (const result of primitives?.results ?? []) {
      expect(result.status).toBe('pending');
      expect(result.revision).toBe(0);
    }
    expect(results).toHaveLength(3);
  });

  it('retains every result across a close/reopen cycle with several models', async () => {
    const extraModels = [await insertModel('bench-model-b'), await insertModel('bench-model-c')];
    const { benchmark, results } = createBenchmarkFixture({ modelIds: [modelId, ...extraModels] });
    await repository.create(benchmark);
    await db.destroy();

    const reopenedDb = createDatabase({ databasePath });
    const reopenedRepository = new SqliteBenchmarkRepository(reopenedDb);
    const loaded = await reopenedRepository.find(benchmark.id);
    expect(loaded?.toPrimitives().results).toHaveLength(3);
    expect(loaded?.toPrimitives().results.map((result) => result.id).sort()).toEqual(
      results.map((result) => result.id.value).sort(),
    );
    await reopenedDb.destroy();
  });

  it('keeps concurrent terminal writes from separate attempts revision-monotonic and the benchmark state consistent', async () => {
    const extraModel = await insertModel('bench-model-b');
    const { benchmark, results } = createBenchmarkFixture({ modelIds: [modelId, extraModel] });
    await repository.create(benchmark);

    const first = succeed(results[0] as BenchmarkResult);
    const second = succeed(results[1] as BenchmarkResult);
    benchmark.replaceResult(first);
    benchmark.replaceResult(second);
    const finished = benchmark.finalize(FINISHED_AT);

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const order = attempt % 2 === 0 ? [[first, benchmark], [second, finished]] : [[second, finished], [first, benchmark]];
      await Promise.all(order.map(([result, updatedBenchmark]) => repository.saveTerminalResult(result as BenchmarkResult, updatedBenchmark as Benchmark)));

      const benchmarkRow = await db
        .selectFrom('benchmarks')
        .select(['status', 'revision', 'finished_at'])
        .where('id', '=', benchmark.id.value)
        .executeTakeFirst();
      expect(benchmarkRow?.status).toBe('succeeded');
      expect(benchmarkRow?.revision).toBe(1);
      expect(benchmarkRow?.finished_at).toBe(FINISHED_AT);

      const resultRows = await db
        .selectFrom('benchmark_results')
        .select(['id', 'status', 'revision'])
        .where('benchmark_id', '=', benchmark.id.value)
        .execute();
      expect(resultRows).toHaveLength(2);
      for (const row of resultRows) {
        expect(row.status).toBe('succeeded');
        expect(row.revision).toBe(3);
      }

      await db
        .updateTable('benchmark_results')
        .set({ status: 'pending', response_text: null, revision: 0 })
        .where('benchmark_id', '=', benchmark.id.value)
        .execute();
      await db
        .updateTable('benchmarks')
        .set({ status: 'running', finished_at: null, revision: 0 })
        .where('id', '=', benchmark.id.value)
        .execute();
    }
  });

  describe('list', () => {
    async function insertListBenchmark(options: {
      id: string;
      prompt: string;
      status: string;
      startedAt: string;
      resultIds: string[];
    }): Promise<void> {
      await db
        .insertInto('benchmarks')
        .values({
          id: options.id,
          prompt: options.prompt,
          common_settings_json: JSON.stringify(CommonSettings.default().primitives),
          status: options.status,
          started_at: options.startedAt,
          finished_at: null,
          revision: 0,
          created_at: options.startedAt,
        })
        .execute();
      for (const resultId of options.resultIds) {
        await db
          .insertInto('benchmark_results')
          .values({
            id: resultId,
            benchmark_id: options.id,
            model_id: null,
            provider_name_snapshot: 'Fixture Host',
            provider_protocol_snapshot: 'openai_chat_completions',
            model_display_name_snapshot: 'Fixture model',
            external_model_id_snapshot: 'fixture-model',
            price_id_snapshot: null,
            input_rate_snapshot: null,
            output_rate_snapshot: null,
            status: 'succeeded',
            response_text: 'Paris',
            error_category: null,
            error_message: null,
            provider_http_status: null,
            provider_request_id: null,
            ttft_ms: null,
            total_ms: null,
            generation_tps: null,
            input_tokens: null,
            output_tokens: null,
            usage_source: 'none',
            estimated_cost_usd: null,
            cost_state: 'unavailable',
            cost_unavailable_reason: 'no_usage',
            provider_cost: null,
            provider_cost_unit: null,
            started_at: null,
            finished_at: null,
            revision: 1,
            created_at: options.startedAt,
            updated_at: options.startedAt,
          })
          .execute();
      }
    }

    it('returns summaries ordered by startedAt DESC with id DESC as tie-break, plus model counts and totalItems', async () => {
      await insertListBenchmark({
        id: 'bm-old',
        prompt: 'Older comparison',
        status: 'succeeded',
        startedAt: '2026-12-01T10:00:00.000Z',
        resultIds: ['bm-old-r1', 'bm-old-r2'],
      });
      await insertListBenchmark({
        id: 'bm-new-a',
        prompt: 'Newer comparison A',
        status: 'failed',
        startedAt: '2026-12-02T10:00:00.000Z',
        resultIds: ['bm-new-a-r1'],
      });
      await insertListBenchmark({
        id: 'bm-new-b',
        prompt: 'Newer comparison B',
        status: 'running',
        startedAt: '2026-12-02T10:00:00.000Z',
        resultIds: [],
      });

      const page = await repository.list({ page: 1, pageSize: 20, status: null });

      expect(page.items.map((item) => item.id)).toEqual(['bm-new-b', 'bm-new-a', 'bm-old']);
      expect(page.items.map((item) => item.modelCount)).toEqual([0, 1, 2]);
      expect(page.items.map((item) => item.status)).toEqual(['running', 'failed', 'succeeded']);
      expect(page.items.map((item) => item.startedAt)).toEqual([
        '2026-12-02T10:00:00.000Z',
        '2026-12-02T10:00:00.000Z',
        '2026-12-01T10:00:00.000Z',
      ]);
      expect(page.items.find((item) => item.id === 'bm-old')?.prompt).toBe('Older comparison');
      expect(page.totalItems).toBe(3);
    });

    it('slices the requested page with limit and offset', async () => {
      await insertListBenchmark({
        id: 'bm-1',
        prompt: 'First',
        status: 'succeeded',
        startedAt: '2026-12-01T10:00:00.000Z',
        resultIds: [],
      });
      await insertListBenchmark({
        id: 'bm-2',
        prompt: 'Second',
        status: 'failed',
        startedAt: '2026-12-02T10:00:00.000Z',
        resultIds: [],
      });
      await insertListBenchmark({
        id: 'bm-3',
        prompt: 'Third',
        status: 'running',
        startedAt: '2026-12-03T10:00:00.000Z',
        resultIds: [],
      });

      const secondPage = await repository.list({ page: 2, pageSize: 2, status: null });

      expect(secondPage.items.map((item) => item.id)).toEqual(['bm-1']);
      expect(secondPage.totalItems).toBe(3);

      const beyondLast = await repository.list({ page: 5, pageSize: 2, status: null });

      expect(beyondLast.items).toEqual([]);
      expect(beyondLast.totalItems).toBe(3);
    });

    it('composes the status filter with pagination and counts only the matching rows', async () => {
      await insertListBenchmark({
        id: 'bm-failed-1',
        prompt: 'Failed one',
        status: 'failed',
        startedAt: '2026-12-01T10:00:00.000Z',
        resultIds: [],
      });
      await insertListBenchmark({
        id: 'bm-failed-2',
        prompt: 'Failed two',
        status: 'failed',
        startedAt: '2026-12-02T10:00:00.000Z',
        resultIds: [],
      });
      await insertListBenchmark({
        id: 'bm-succeeded',
        prompt: 'Succeeded one',
        status: 'succeeded',
        startedAt: '2026-12-03T10:00:00.000Z',
        resultIds: [],
      });

      const failedPage = await repository.list({ page: 1, pageSize: 1, status: 'failed' });

      expect(failedPage.items.map((item) => item.id)).toEqual(['bm-failed-2']);
      expect(failedPage.totalItems).toBe(2);

      const succeededPage = await repository.list({ page: 1, pageSize: 20, status: 'succeeded' });

      expect(succeededPage.items.map((item) => item.id)).toEqual(['bm-succeeded']);
      expect(succeededPage.totalItems).toBe(1);
    });
  });

  describe('startup recovery', () => {
    const RECOVERED_AT = '2026-12-08T11:30:00.000Z';

    async function insertResult(options: {
      resultId: string;
      status: string;
      revision: number;
      responseText?: string | null;
      ttftMs?: number | null;
      totalMs?: number | null;
      inputTokens?: number | null;
      outputTokens?: number | null;
    }): Promise<void> {
      await db
        .insertInto('benchmark_results')
        .values({
          id: options.resultId,
          benchmark_id: '99999999-0000-4000-8000-000000000001',
          model_id: null,
          provider_name_snapshot: 'Recovery Host',
          provider_protocol_snapshot: 'openai_chat_completions',
          model_display_name_snapshot: 'Recovery model',
          external_model_id_snapshot: 'recovery-model',
          price_id_snapshot: null,
          input_rate_snapshot: null,
          output_rate_snapshot: null,
          status: options.status,
          response_text: options.responseText ?? null,
          error_category: null,
          error_message: null,
          provider_http_status: null,
          provider_request_id: null,
          ttft_ms: options.ttftMs ?? null,
          total_ms: options.totalMs ?? null,
          generation_tps: null,
          input_tokens: options.inputTokens ?? null,
          output_tokens: options.outputTokens ?? null,
          usage_source: options.inputTokens === undefined ? 'none' : 'provider_reported',
          estimated_cost_usd: null,
          cost_state: 'unavailable',
          cost_unavailable_reason: 'no_usage',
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

    async function insertBenchmarkFixture(status: string, revision: number): Promise<void> {
      await db
        .insertInto('benchmarks')
        .values({
          id: '99999999-0000-4000-8000-000000000001',
          prompt: 'Recovery fixture',
          common_settings_json: JSON.stringify(CommonSettings.default().primitives),
          status,
          started_at: STARTED_AT,
          finished_at: null,
          revision,
          created_at: STARTED_AT,
        })
        .execute();
    }

    async function resultRowById(resultId: string) {
      const row = await db
        .selectFrom('benchmark_results')
        .select(['id', 'status', 'error_category', 'error_message', 'finished_at', 'revision', 'response_text', 'ttft_ms', 'total_ms', 'input_tokens', 'output_tokens'])
        .where('id', '=', resultId)
        .executeTakeFirst();
      if (!row) {
        throw new Error(`missing result ${resultId}`);
      }
      return row;
    }

    it('finds only pending, running and streaming result ids', async () => {
      await insertBenchmarkFixture('running', 0);
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000001', status: 'pending', revision: 0 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000002', status: 'running', revision: 1 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000003', status: 'streaming', revision: 2 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000004', status: 'succeeded', revision: 3 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000005', status: 'failed', revision: 2 });

      const ids = await repository.findNonTerminalResultIds();

      expect(ids.map((id) => id.value)).toEqual([
        'c0000000-0000-4000-8000-000000000001',
        'c0000000-0000-4000-8000-000000000002',
        'c0000000-0000-4000-8000-000000000003',
      ]);
    });

    it('marks non-terminal results interrupted, preserves partial data and recomputes the aggregate in one commit', async () => {
      await insertBenchmarkFixture('running', 4);
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000004', status: 'succeeded', revision: 5, responseText: 'Full', ttftMs: 100, totalMs: 1200, inputTokens: 10, outputTokens: 30 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000003', status: 'streaming', revision: 3, responseText: 'Partial text kept', ttftMs: 150, inputTokens: 8 });

      const ids = await repository.findNonTerminalResultIds();
      await repository.reconcileInterrupted(ids, RECOVERED_AT);

      const interrupted = await resultRowById('c0000000-0000-4000-8000-000000000003');
      expect(interrupted.status).toBe('interrupted');
      expect(interrupted.error_category).toBe('interrupted');
      expect(interrupted.error_message).toBe('The attempt was interrupted before it could finish');
      expect(interrupted.finished_at).toBe(RECOVERED_AT);
      expect(interrupted.revision).toBe(4);
      expect(interrupted.response_text).toBe('Partial text kept');
      expect(interrupted.ttft_ms).toBe(150);
      expect(interrupted.input_tokens).toBe(8);

      const untouched = await resultRowById('c0000000-0000-4000-8000-000000000004');
      expect(untouched.status).toBe('succeeded');
      expect(untouched.revision).toBe(5);
      expect(untouched.finished_at).toBeNull();

      const benchmarkRow = await db
        .selectFrom('benchmarks')
        .select(['status', 'finished_at', 'revision'])
        .where('id', '=', '99999999-0000-4000-8000-000000000001')
        .executeTakeFirst();
      expect(benchmarkRow?.status).toBe('partial_failure');
      expect(benchmarkRow?.finished_at).toBe(RECOVERED_AT);
      expect(benchmarkRow?.revision).toBe(5);
    });

    it('computes an interrupted aggregate when no result succeeded and a failed sibling stays failed', async () => {
      await insertBenchmarkFixture('running', 1);
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000005', status: 'failed', revision: 2, totalMs: 300 });
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000001', status: 'pending', revision: 0 });

      const ids = await repository.findNonTerminalResultIds();
      await repository.reconcileInterrupted(ids, RECOVERED_AT);

      const benchmarkRow = await db
        .selectFrom('benchmarks')
        .select(['status', 'revision'])
        .where('id', '=', '99999999-0000-4000-8000-000000000001')
        .executeTakeFirst();
      expect(benchmarkRow?.status).toBe('interrupted');
      expect(benchmarkRow?.revision).toBe(2);
    });

    it('is idempotent: reconciling twice does not bump revisions again', async () => {
      await insertBenchmarkFixture('running', 0);
      await insertResult({ resultId: 'c0000000-0000-4000-8000-000000000002', status: 'running', revision: 1 });

      const firstIds = await repository.findNonTerminalResultIds();
      await repository.reconcileInterrupted(firstIds, RECOVERED_AT);
      const secondIds = await repository.findNonTerminalResultIds();
      await repository.reconcileInterrupted(secondIds, RECOVERED_AT);

      expect(secondIds).toEqual([]);
      const result = await resultRowById('c0000000-0000-4000-8000-000000000002');
      expect(result.status).toBe('interrupted');
      expect(result.revision).toBe(2);
      const benchmarkRow = await db
        .selectFrom('benchmarks')
        .select(['status', 'revision'])
        .where('id', '=', '99999999-0000-4000-8000-000000000001')
        .executeTakeFirst();
      expect(benchmarkRow?.revision).toBe(1);
    });
  });
});
