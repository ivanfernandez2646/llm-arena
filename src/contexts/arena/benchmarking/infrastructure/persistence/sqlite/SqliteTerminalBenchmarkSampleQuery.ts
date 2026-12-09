import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { TerminalBenchmarkSample } from '../../../domain/TerminalBenchmarkSample';
import type { TerminalBenchmarkSamplePrimitives, TerminalBenchmarkSampleStatus } from '../../../domain/TerminalBenchmarkSample';
import type { TerminalBenchmarkSampleQuery } from '../../../domain/TerminalBenchmarkSampleQuery';

const TERMINAL_RESULT_STATUSES = ['succeeded', 'failed', 'timed_out', 'interrupted'];

export class SqliteTerminalBenchmarkSampleQuery implements TerminalBenchmarkSampleQuery {
  constructor(private readonly db: Kysely<Database>) {}

  async find(): Promise<TerminalBenchmarkSample[]> {
    const rows = await this.db
      .selectFrom('benchmark_results')
      .innerJoin('benchmarks', 'benchmarks.id', 'benchmark_results.benchmark_id')
      .leftJoin('models', 'models.id', 'benchmark_results.model_id')
      .select([
        'benchmark_results.id as result_id',
        'benchmark_results.benchmark_id',
        'benchmarks.started_at as benchmark_started_at',
        'benchmark_results.model_id',
        'models.provider_id',
        'benchmark_results.provider_name_snapshot',
        'benchmark_results.model_display_name_snapshot',
        'benchmark_results.status',
        'benchmark_results.error_category',
        'benchmark_results.ttft_ms',
        'benchmark_results.total_ms',
        'benchmark_results.generation_tps',
        'benchmark_results.input_tokens',
        'benchmark_results.output_tokens',
        'benchmark_results.estimated_cost_usd',
        'benchmark_results.cost_state',
        'benchmark_results.revision',
      ])
      .where('benchmark_results.status', 'in', TERMINAL_RESULT_STATUSES)
      .orderBy('benchmark_results.created_at', 'asc')
      .orderBy('benchmark_results.id', 'asc')
      .execute();
    return rows.map(toSample);
  }
}

function toSample(row: {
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
  revision: number;
}): TerminalBenchmarkSample {
  const primitives: TerminalBenchmarkSamplePrimitives = {
    resultId: row.result_id,
    benchmarkId: row.benchmark_id,
    benchmarkStartedAt: row.benchmark_started_at,
    modelId: row.model_id,
    providerId: row.provider_id,
    providerNameSnapshot: row.provider_name_snapshot,
    modelDisplayNameSnapshot: row.model_display_name_snapshot,
    status: row.status as TerminalBenchmarkSampleStatus,
    errorCategory: row.error_category,
    ttftMs: row.ttft_ms,
    totalMs: row.total_ms,
    generationTps: row.generation_tps,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    estimatedCostUsd: row.estimated_cost_usd,
    costState: row.cost_state as TerminalBenchmarkSamplePrimitives['costState'],
    revision: row.revision,
  };
  return TerminalBenchmarkSample.fromPrimitives(primitives);
}
