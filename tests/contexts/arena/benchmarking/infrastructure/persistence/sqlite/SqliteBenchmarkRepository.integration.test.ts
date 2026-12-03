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

function createBenchmarkAggregate(options: {
  priceSnapshot?: PriceSnapshot;
  benchmarkId?: string;
  resultId?: string;
} = {}): { benchmark: Benchmark; result: BenchmarkResult } {
  const benchmarkId = options.benchmarkId ?? crypto.randomUUID();
  const resultId = options.resultId ?? crypto.randomUUID();
  const benchmark = Benchmark.create({
    id: BenchmarkId.fromValue(benchmarkId),
    prompt: Prompt.fromValue('What is the capital of France?'),
    commonSettings: CommonSettings.default(),
    startedAt: STARTED_AT,
    createdAt: STARTED_AT,
  });
  const result = BenchmarkResult.create({
    id: BenchmarkResultId.fromValue(resultId),
    benchmarkId,
    modelId,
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
  return { benchmark, result };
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
    const { benchmark, result } = createBenchmarkAggregate();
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
    const { benchmark } = createBenchmarkAggregate();
    await repository.create(benchmark);

    const duplicateId = benchmark.toPrimitives().id;
    const duplicate = createBenchmarkAggregate({ benchmarkId: duplicateId, resultId: crypto.randomUUID() });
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
    const { benchmark, result } = createBenchmarkAggregate({ priceSnapshot });
    await repository.create(benchmark);

    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    const finished = benchmark.markSucceeded(FINISHED_AT);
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
    const { benchmark, result } = createBenchmarkAggregate();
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
    await repository.saveTerminalResult(terminal, benchmark.markSucceeded(FINISHED_AT));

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
    const { benchmark, result } = createBenchmarkAggregate();
    await repository.create(benchmark);

    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    const finishedBenchmark = benchmark.markSucceeded(FINISHED_AT);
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
    const { benchmark } = createBenchmarkAggregate({ priceSnapshot });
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
    const { benchmark, result } = createBenchmarkAggregate({ priceSnapshot: PriceSnapshot.none() });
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
    await repository.saveTerminalResult(terminal, benchmark.markSucceeded(FINISHED_AT));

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
    const { benchmark, result } = createBenchmarkAggregate();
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
    const { benchmark, result } = createBenchmarkAggregate();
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
    const { benchmark, result } = createBenchmarkAggregate();
    await repository.create(benchmark);
    const terminal = succeed(result);
    benchmark.replaceResult(terminal);
    await repository.saveTerminalResult(terminal, benchmark.markSucceeded(FINISHED_AT));
    await db.destroy();

    const reopenedDb = createDatabase({ databasePath });
    const reopenedRepository = new SqliteBenchmarkRepository(reopenedDb);
    const loaded = await reopenedRepository.find(benchmark.id);
    expect(loaded?.statusValue).toBe('succeeded');
    expect(loaded?.toPrimitives().results[0]?.responseText).toBe('Paris');
    expect(loaded?.toPrimitives().results[0]?.revision).toBe(3);
    await reopenedDb.destroy();
  });
});
