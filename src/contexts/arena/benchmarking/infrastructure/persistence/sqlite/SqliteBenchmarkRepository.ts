import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { InvalidResultPersistence } from '../../../domain/InvalidResultPersistence';
import { CommonSettings } from '../../../domain/CommonSettings';
import { Benchmark, type BenchmarkPrimitives } from '../../../domain/Benchmark';
import type { BenchmarkResult, BenchmarkResultPrimitives } from '../../../domain/BenchmarkResult';
import type { BenchmarkRepository } from '../../../domain/BenchmarkRepository';
import type { BenchmarkId } from '../../../domain/BenchmarkId';
import { BenchmarkResultId } from '../../../domain/BenchmarkResultId';
import type { ResultStatusValue } from '../../../domain/ResultStatus';
import type { BenchmarkListCriteria } from '../../../domain/BenchmarkListCriteria';
import type { BenchmarkListPage } from '../../../domain/BenchmarkListPage';
import type { BenchmarkSummaryPrimitives } from '../../../domain/BenchmarkSummary';

const TERMINAL_RESULT_STATUSES = new Set(['succeeded', 'failed', 'timed_out', 'interrupted']);
const NON_TERMINAL_RESULT_STATUSES = ['pending', 'running', 'streaming'];
const INTERRUPTION_MESSAGE = 'The attempt was interrupted before it could finish';

export class SqliteBenchmarkRepository implements BenchmarkRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async create(benchmark: Benchmark): Promise<void> {
    const primitives = benchmark.toPrimitives();
    await this.db.transaction().execute(async (trx) => {
      await trx.insertInto('benchmarks').values(toBenchmarkRow(primitives)).execute();
      for (const result of primitives.results) {
        await trx.insertInto('benchmark_results').values(toResultRow(result)).execute();
      }
    });
  }

  async find(id: BenchmarkId): Promise<Benchmark | null> {
    const benchmarkRow = await this.db
      .selectFrom('benchmarks')
      .selectAll()
      .where('id', '=', id.value)
      .executeTakeFirst();
    if (benchmarkRow === undefined) {
      return null;
    }
    const resultRows = await this.db
      .selectFrom('benchmark_results')
      .selectAll()
      .where('benchmark_id', '=', id.value)
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return Benchmark.fromPrimitives({
      ...toBenchmarkPrimitives(benchmarkRow),
      results: resultRows.map(toResultPrimitives),
    });
  }

  async list(criteria: BenchmarkListCriteria): Promise<BenchmarkListPage> {
    const offset = (criteria.page - 1) * criteria.pageSize;
    const rows = await this.db
      .selectFrom('benchmarks')
      .select((eb) => [
        'id',
        'prompt',
        'status',
        'started_at',
        eb
          .selectFrom('benchmark_results')
          .select(eb.fn.countAll<number>().as('model_count'))
          .whereRef('benchmark_results.benchmark_id', '=', 'benchmarks.id')
          .as('model_count'),
      ])
      .$if(criteria.status !== null, (qb) => qb.where('status', '=', criteria.status as string))
      .orderBy('started_at', 'desc')
      .orderBy('id', 'desc')
      .limit(criteria.pageSize)
      .offset(offset)
      .execute();
    const totalRow = await this.db
      .selectFrom('benchmarks')
      .select((eb) => eb.fn.countAll<number>().as('total_items'))
      .$if(criteria.status !== null, (qb) => qb.where('status', '=', criteria.status as string))
      .executeTakeFirst();
    return {
      items: rows.map(toSummaryPrimitives),
      totalItems: totalRow?.total_items ?? 0,
    };
  }

  async findNonTerminalResultIds(): Promise<BenchmarkResultId[]> {
    const rows = await this.db
      .selectFrom('benchmark_results')
      .select(['id'])
      .where('status', 'in', NON_TERMINAL_RESULT_STATUSES)
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .execute();
    return rows.map((row) => BenchmarkResultId.fromValue(row.id));
  }

  async reconcileInterrupted(resultIds: BenchmarkResultId[], recoveredAt: string): Promise<void> {
    if (resultIds.length === 0) {
      return;
    }
    const ids = resultIds.map((resultId) => resultId.value);
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('benchmark_results')
        .set({
          status: 'interrupted',
          error_category: 'interrupted',
          error_message: INTERRUPTION_MESSAGE,
          finished_at: recoveredAt,
          updated_at: recoveredAt,
          revision: sql`revision + 1`,
        })
        .where('id', 'in', ids)
        .where('status', 'in', NON_TERMINAL_RESULT_STATUSES)
        .execute();

      const affectedBenchmarks = await trx
        .selectFrom('benchmark_results')
        .select(['benchmark_id'])
        .where('id', 'in', ids)
        .where('status', '=', 'interrupted')
        .where('finished_at', '=', recoveredAt)
        .groupBy('benchmark_id')
        .execute();

      for (const { benchmark_id } of affectedBenchmarks) {
        const benchmarkRow = await trx
          .selectFrom('benchmarks')
          .select(['revision'])
          .where('id', '=', benchmark_id)
          .executeTakeFirst();
        if (benchmarkRow === undefined) {
          continue;
        }
        const resultStatuses = await trx
          .selectFrom('benchmark_results')
          .select(['status'])
          .where('benchmark_id', '=', benchmark_id)
          .execute();
        const status = Benchmark.finalStatusFor(
          resultStatuses.map((row) => row.status as ResultStatusValue),
        );
        await trx
          .updateTable('benchmarks')
          .set({ status, finished_at: recoveredAt, revision: benchmarkRow.revision + 1 })
          .where('id', '=', benchmark_id)
          .where('revision', '<', benchmarkRow.revision + 1)
          .execute();
      }
    });
  }

  async saveResultCheckpoint(result: BenchmarkResult): Promise<void> {
    const primitives = result.toPrimitives();
    if (TERMINAL_RESULT_STATUSES.has(primitives.status)) {
      throw new InvalidResultPersistence(
        'saveResultCheckpoint',
        'a terminal result can only be saved through saveTerminalResult',
      );
    }
    await this.db
      .updateTable('benchmark_results')
      .set({
        status: primitives.status,
        response_text: primitives.responseText,
        started_at: primitives.startedAt,
        revision: primitives.revision,
        updated_at: primitives.updatedAt,
      })
      .where('id', '=', primitives.id)
      .execute();
  }

  async saveTerminalResult(result: BenchmarkResult, benchmark: Benchmark): Promise<void> {
    const resultPrimitives = result.toPrimitives();
    const benchmarkPrimitives = benchmark.toPrimitives();
    if (!TERMINAL_RESULT_STATUSES.has(resultPrimitives.status)) {
      throw new InvalidResultPersistence(
        'saveTerminalResult',
        'only a terminal result can be saved as terminal',
      );
    }
    await this.db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom('benchmark_results')
        .select(['status'])
        .where('id', '=', resultPrimitives.id)
        .executeTakeFirst();
      // Duplicate terminal writes are a no-op: the result keeps its first terminal
      // state and no second revision is emitted (docs/persistence.md §4.4).
      if (existing === undefined || TERMINAL_RESULT_STATUSES.has(existing.status)) {
        return;
      }
      await trx
        .updateTable('benchmark_results')
        .set(toResultTerminalUpdate(resultPrimitives))
        .where('id', '=', resultPrimitives.id)
        .execute();
      await trx
        .updateTable('benchmarks')
        .set({
          status: benchmarkPrimitives.status,
          finished_at: benchmarkPrimitives.finishedAt,
          revision: benchmarkPrimitives.revision,
        })
        .where('id', '=', benchmarkPrimitives.id)
        .where('revision', '<', benchmarkPrimitives.revision)
        .execute();
    });
  }
}

function toSummaryPrimitives(row: {
  id: string;
  prompt: string;
  status: string;
  started_at: string;
  model_count: number | null;
}): BenchmarkSummaryPrimitives {
  return {
    id: row.id,
    prompt: row.prompt,
    status: row.status as BenchmarkPrimitives['status'],
    startedAt: row.started_at,
    modelCount: row.model_count ?? 0,
  };
}

function toBenchmarkRow(primitives: BenchmarkPrimitives) {
  return {
    id: primitives.id,
    prompt: primitives.prompt,
    common_settings_json: JSON.stringify(primitives.commonSettings),
    status: primitives.status,
    started_at: primitives.startedAt,
    finished_at: primitives.finishedAt,
    revision: primitives.revision,
    created_at: primitives.createdAt,
  };
}

function toResultRow(primitives: BenchmarkResultPrimitives) {
  return {
    id: primitives.id,
    benchmark_id: primitives.benchmarkId,
    model_id: primitives.modelId,
    provider_name_snapshot: primitives.providerNameSnapshot,
    provider_protocol_snapshot: primitives.providerProtocolSnapshot,
    model_display_name_snapshot: primitives.modelDisplayNameSnapshot,
    external_model_id_snapshot: primitives.externalModelIdSnapshot,
    price_id_snapshot: primitives.priceIdSnapshot,
    input_rate_snapshot: primitives.inputRateSnapshot,
    output_rate_snapshot: primitives.outputRateSnapshot,
    status: primitives.status,
    response_text: primitives.responseText,
    error_category: primitives.errorCategory,
    error_message: primitives.errorMessage,
    provider_http_status: primitives.providerHttpStatus,
    provider_request_id: primitives.providerRequestId,
    ttft_ms: primitives.ttftMs,
    total_ms: primitives.totalMs,
    generation_tps: primitives.generationTps,
    input_tokens: primitives.inputTokens,
    output_tokens: primitives.outputTokens,
    usage_source: primitives.usageSource,
    estimated_cost_usd: primitives.estimatedCostUsd,
    cost_state: primitives.costState,
    cost_unavailable_reason: primitives.costUnavailableReason,
    provider_cost: primitives.providerCost,
    provider_cost_unit: primitives.providerCostUnit,
    started_at: primitives.startedAt,
    finished_at: primitives.finishedAt,
    revision: primitives.revision,
    created_at: primitives.createdAt,
    updated_at: primitives.updatedAt,
  };
}

// Snapshot columns are never part of a terminal update: catalog, price and settings
// snapshots stay exactly as written before dispatch (docs/persistence.md §3.5).
function toResultTerminalUpdate(primitives: BenchmarkResultPrimitives) {
  return {
    status: primitives.status,
    response_text: primitives.responseText,
    error_category: primitives.errorCategory,
    error_message: primitives.errorMessage,
    provider_http_status: primitives.providerHttpStatus,
    provider_request_id: primitives.providerRequestId,
    ttft_ms: primitives.ttftMs,
    total_ms: primitives.totalMs,
    generation_tps: primitives.generationTps,
    input_tokens: primitives.inputTokens,
    output_tokens: primitives.outputTokens,
    usage_source: primitives.usageSource,
    estimated_cost_usd: primitives.estimatedCostUsd,
    cost_state: primitives.costState,
    cost_unavailable_reason: primitives.costUnavailableReason,
    provider_cost: primitives.providerCost,
    provider_cost_unit: primitives.providerCostUnit,
    started_at: primitives.startedAt,
    finished_at: primitives.finishedAt,
    revision: primitives.revision,
    updated_at: primitives.updatedAt,
  };
}

function toBenchmarkPrimitives(row: {
  id: string;
  prompt: string;
  common_settings_json: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  revision: number;
  created_at: string;
}): Omit<BenchmarkPrimitives, 'results'> {
  return {
    id: row.id,
    prompt: row.prompt,
    commonSettings: CommonSettings.fromValue(JSON.parse(row.common_settings_json)).primitives,
    status: row.status as BenchmarkPrimitives['status'],
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    revision: row.revision,
    createdAt: row.created_at,
  };
}

function toResultPrimitives(row: BenchmarkResultsRow): BenchmarkResultPrimitives {
  return {
    id: row.id,
    benchmarkId: row.benchmark_id,
    modelId: row.model_id,
    providerNameSnapshot: row.provider_name_snapshot,
    providerProtocolSnapshot: row.provider_protocol_snapshot,
    modelDisplayNameSnapshot: row.model_display_name_snapshot,
    externalModelIdSnapshot: row.external_model_id_snapshot,
    priceIdSnapshot: row.price_id_snapshot,
    inputRateSnapshot: row.input_rate_snapshot,
    outputRateSnapshot: row.output_rate_snapshot,
    status: row.status as BenchmarkResultPrimitives['status'],
    responseText: row.response_text,
    errorCategory: row.error_category as BenchmarkResultPrimitives['errorCategory'],
    errorMessage: row.error_message,
    providerHttpStatus: row.provider_http_status,
    providerRequestId: row.provider_request_id,
    ttftMs: row.ttft_ms,
    totalMs: row.total_ms,
    generationTps: row.generation_tps,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    usageSource: row.usage_source,
    estimatedCostUsd: row.estimated_cost_usd,
    costState: row.cost_state as BenchmarkResultPrimitives['costState'],
    costUnavailableReason: row.cost_unavailable_reason as BenchmarkResultPrimitives['costUnavailableReason'],
    providerCost: row.provider_cost,
    providerCostUnit: row.provider_cost_unit,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type BenchmarkResultsRow = {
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
};
