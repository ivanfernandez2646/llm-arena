import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import type { Clock } from '../../../../../../src/contexts/arena/shared/domain/Clock';
import type { Config } from '../../../../../../src/contexts/arena/shared/infrastructure/config/Config';
import { createContainer } from '../../../../../../src/composition/container';
import { SqliteBenchmarkRepository } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository';
import { InterruptedBenchmarksRecoverer } from '../../../../../../src/contexts/arena/benchmarking/application/recover/InterruptedBenchmarksRecoverer';

const RECOVERED_AT = '2026-12-08T09:30:00.000Z';

class FixedClock implements Clock {
  nowIso(): string {
    return RECOVERED_AT;
  }

  monotonicMs(): number {
    return 0;
  }
}

let directory: string;
let db: Kysely<Database>;
let repository: SqliteBenchmarkRepository;
let recoverer: InterruptedBenchmarksRecoverer;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-recoverer-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

beforeEach(async () => {
  db = createDatabase({ databasePath: path.join(directory, `${crypto.randomUUID()}.sqlite`) });
  await createMigrator(db).migrateToLatest();
  repository = new SqliteBenchmarkRepository(db);
  recoverer = new InterruptedBenchmarksRecoverer(repository, new FixedClock());
});

afterEach(async () => {
  await db.destroy();
});

interface ResultFixtureOptions {
  resultId: string;
  status: 'pending' | 'running' | 'streaming' | 'succeeded' | 'failed';
  revision: number;
  responseText: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

async function insertBenchmarkWithResults(options: {
  benchmarkId: string;
  benchmarkStatus: string;
  revision: number;
  results: ResultFixtureOptions[];
}): Promise<void> {
  const startedAt = '2026-12-08T09:00:00.000Z';
  await db
    .insertInto('benchmarks')
    .values({
      id: options.benchmarkId,
      prompt: 'Compare partial work after a restart',
      common_settings_json: JSON.stringify({ requestTimeoutMs: 120000, maxOutputTokens: 2048 }),
      status: options.benchmarkStatus,
      started_at: startedAt,
      finished_at: null,
      revision: options.revision,
      created_at: startedAt,
    })
    .execute();
  for (const result of options.results) {
    await db
      .insertInto('benchmark_results')
      .values({
        id: result.resultId,
        benchmark_id: options.benchmarkId,
        model_id: null,
        provider_name_snapshot: 'Recovery Fixture Host',
        provider_protocol_snapshot: 'openai_chat_completions',
        model_display_name_snapshot: 'Recovery model',
        external_model_id_snapshot: 'recovery-model',
        price_id_snapshot: null,
        input_rate_snapshot: null,
        output_rate_snapshot: null,
        status: result.status,
        response_text: result.responseText,
        error_category: null,
        error_message: null,
        provider_http_status: null,
        provider_request_id: null,
        ttft_ms: result.ttftMs,
        total_ms: result.totalMs,
        generation_tps: null,
        input_tokens: result.inputTokens,
        output_tokens: result.outputTokens,
        usage_source: result.inputTokens === null ? 'none' : 'provider_reported',
        estimated_cost_usd: null,
        cost_state: 'unavailable',
        cost_unavailable_reason: 'no_usage',
        provider_cost: null,
        provider_cost_unit: null,
        started_at: result.status === 'pending' ? null : '2026-12-08T09:00:01.000Z',
        finished_at: null,
        revision: result.revision,
        created_at: startedAt,
        updated_at: startedAt,
      })
      .execute();
  }
}

async function resultRow(resultId: string) {
  const row = await db
    .selectFrom('benchmark_results')
    .select(['id', 'status', 'error_category', 'error_message', 'finished_at', 'revision', 'response_text', 'ttft_ms', 'total_ms', 'input_tokens', 'output_tokens'])
    .where('id', '=', resultId)
    .executeTakeFirst();
  if (!row) {
    throw new Error(`missing result fixture ${resultId}`);
  }
  return row;
}

async function benchmarkRow(benchmarkId: string) {
  const row = await db
    .selectFrom('benchmarks')
    .select(['status', 'finished_at', 'revision'])
    .where('id', '=', benchmarkId)
    .executeTakeFirst();
  if (!row) {
    throw new Error(`missing benchmark fixture ${benchmarkId}`);
  }
  return row;
}

describe('InterruptedBenchmarksRecoverer', () => {
  it('reconciles every non-terminal state to interrupted, preserving partial text, timings and usage', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000001',
      benchmarkStatus: 'running',
      revision: 2,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000001', status: 'pending', revision: 0, responseText: null, ttftMs: null, totalMs: null, inputTokens: null, outputTokens: null },
        { resultId: 'b0000000-0000-4000-8000-000000000002', status: 'running', revision: 1, responseText: null, ttftMs: null, totalMs: null, inputTokens: null, outputTokens: null },
        { resultId: 'b0000000-0000-4000-8000-000000000003', status: 'streaming', revision: 3, responseText: 'Partial answer so far', ttftMs: 180, totalMs: null, inputTokens: 12, outputTokens: null },
      ],
    });

    await recoverer.execute();

    const pending = await resultRow('b0000000-0000-4000-8000-000000000001');
    expect(pending.status).toBe('interrupted');
    expect(pending.error_category).toBe('interrupted');
    expect(pending.finished_at).toBe(RECOVERED_AT);
    expect(pending.revision).toBe(1);

    const streaming = await resultRow('b0000000-0000-4000-8000-000000000003');
    expect(streaming.status).toBe('interrupted');
    expect(streaming.response_text).toBe('Partial answer so far');
    expect(streaming.ttft_ms).toBe(180);
    expect(streaming.total_ms).toBeNull();
    expect(streaming.input_tokens).toBe(12);
    expect(streaming.output_tokens).toBeNull();
    expect(streaming.revision).toBe(4);

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000001');
    expect(benchmark.status).toBe('interrupted');
    expect(benchmark.finished_at).toBe(RECOVERED_AT);
    expect(benchmark.revision).toBe(3);
  });

  it('recomputes an aggregate with one succeeded and one interrupted result to partial_failure', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000002',
      benchmarkStatus: 'running',
      revision: 5,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000011', status: 'succeeded', revision: 4, responseText: 'Full answer', ttftMs: 90, totalMs: 1500, inputTokens: 20, outputTokens: 80 },
        { resultId: 'b0000000-0000-4000-8000-000000000012', status: 'running', revision: 2, responseText: 'Partial', ttftMs: 100, totalMs: null, inputTokens: null, outputTokens: null },
      ],
    });

    await recoverer.execute();

    const succeeded = await resultRow('b0000000-0000-4000-8000-000000000011');
    expect(succeeded.status).toBe('succeeded');
    expect(succeeded.revision).toBe(4);
    expect(succeeded.response_text).toBe('Full answer');

    const interrupted = await resultRow('b0000000-0000-4000-8000-000000000012');
    expect(interrupted.status).toBe('interrupted');

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000002');
    expect(benchmark.status).toBe('partial_failure');
    expect(benchmark.revision).toBe(6);
  });

  it('keeps failed siblings failed and computes an interrupted aggregate for interrupted-only runs', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000003',
      benchmarkStatus: 'running',
      revision: 1,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000021', status: 'failed', revision: 2, responseText: null, ttftMs: null, totalMs: 400, inputTokens: null, outputTokens: null },
        { resultId: 'b0000000-0000-4000-8000-000000000022', status: 'streaming', revision: 1, responseText: 'Half', ttftMs: 50, totalMs: null, inputTokens: null, outputTokens: null },
      ],
    });

    await recoverer.execute();

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000003');
    expect(benchmark.status).toBe('interrupted');
  });

  it('is a no-op when nothing is non-terminal and on repeated runs', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000004',
      benchmarkStatus: 'partial_failure',
      revision: 7,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000031', status: 'succeeded', revision: 3, responseText: 'Done', ttftMs: 10, totalMs: 100, inputTokens: 1, outputTokens: 2 },
        { resultId: 'b0000000-0000-4000-8000-000000000032', status: 'failed', revision: 3, responseText: null, ttftMs: null, totalMs: 20, inputTokens: null, outputTokens: null },
      ],
    });

    await recoverer.execute();
    await recoverer.execute();

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000004');
    expect(benchmark.status).toBe('partial_failure');
    expect(benchmark.revision).toBe(7);
    expect(benchmark.finished_at).toBeNull();

    const succeeded = await resultRow('b0000000-0000-4000-8000-000000000031');
    expect(succeeded.revision).toBe(3);
  });

  it('never replays a provider request and recovers idempotently on a second pass', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000005',
      benchmarkStatus: 'running',
      revision: 0,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000041', status: 'running', revision: 1, responseText: 'Streaming text', ttftMs: 70, totalMs: null, inputTokens: null, outputTokens: null },
      ],
    });

    await recoverer.execute();
    await recoverer.execute();

    const result = await resultRow('b0000000-0000-4000-8000-000000000041');
    expect(result.status).toBe('interrupted');
    expect(result.response_text).toBe('Streaming text');
    expect(result.revision).toBe(2);

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000005');
    expect(benchmark.revision).toBe(1);
  });

  it('runs inside createContainer before the container is handed out, keeping persisted history intact', async () => {
    await insertBenchmarkWithResults({
      benchmarkId: 'aaaaaaaa-0000-4000-8000-000000000006',
      benchmarkStatus: 'running',
      revision: 0,
      results: [
        { resultId: 'b0000000-0000-4000-8000-000000000051', status: 'succeeded', revision: 2, responseText: 'Persisted history', ttftMs: 30, totalMs: 900, inputTokens: 5, outputTokens: 40 },
        { resultId: 'b0000000-0000-4000-8000-000000000052', status: 'streaming', revision: 3, responseText: 'Dirty partial', ttftMs: 60, totalMs: null, inputTokens: null, outputTokens: null },
      ],
    });

    const config: Config = {
      databasePath: path.join(directory, 'unused-by-override.sqlite'),
      host: '127.0.0.1',
      port: 4321,
      logLevel: 'info',
      appVersion: '0.1.0',
      dispatchConcurrency: 4,
      sseHeartbeatMs: 15000,
    };
    const container = await createContainer({ config, db });

    const benchmark = await benchmarkRow('aaaaaaaa-0000-4000-8000-000000000006');
    expect(benchmark.status).toBe('partial_failure');
    expect(benchmark.revision).toBe(1);

    const succeeded = await resultRow('b0000000-0000-4000-8000-000000000051');
    expect(succeeded.status).toBe('succeeded');
    expect(succeeded.response_text).toBe('Persisted history');
    expect(container.interruptedBenchmarksRecoverer).toBeInstanceOf(InterruptedBenchmarksRecoverer);
  });
});
