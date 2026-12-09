import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import type { AnalyticsFilters } from '../../../domain/AnalyticsFilters';
import { AnalyticsSample } from '../../../domain/AnalyticsSample';
import type { AnalyticsSamplePrimitives } from '../../../domain/AnalyticsSample';
import type { AnalyticsSampleRepository } from '../../../domain/AnalyticsSampleRepository';

type AnalyticsSampleRow = Database['analytics_samples'];

export class SqliteAnalyticsSampleRepository implements AnalyticsSampleRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async upsert(sample: AnalyticsSample): Promise<void> {
    const primitives = sample.toPrimitives();
    await this.db.transaction().execute(async (trx) => {
      await guardedUpsert(trx, primitives);
    });
  }

  async upsertMany(samples: AnalyticsSample[]): Promise<void> {
    if (samples.length === 0) {
      return;
    }
    await this.db.transaction().execute(async (trx) => {
      for (const sample of samples) {
        await guardedUpsert(trx, sample.toPrimitives());
      }
    });
  }

  async search(filters: AnalyticsFilters): Promise<AnalyticsSample[]> {
    const rows = await this.db
      .selectFrom('analytics_samples')
      .selectAll()
      .$if(filters.from !== null, (qb) => qb.where('benchmark_started_at', '>=', filters.from as string))
      .$if(filters.to !== null, (qb) => qb.where('benchmark_started_at', '<', filters.to as string))
      .$if(filters.providerId !== null, (qb) => qb.where('provider_id', '=', filters.providerId as string))
      .$if(filters.modelId !== null, (qb) => qb.where('model_id', '=', filters.modelId as string))
      .orderBy('benchmark_started_at', 'asc')
      .orderBy('result_id', 'asc')
      .execute();
    return rows.map(toSample);
  }
}

async function guardedUpsert(trx: Kysely<Database>, primitives: AnalyticsSamplePrimitives): Promise<void> {
  const existing = await trx
    .selectFrom('analytics_samples')
    .select(['source_revision'])
    .where('result_id', '=', primitives.resultId)
    .executeTakeFirst();
  if (existing !== undefined && existing.source_revision >= primitives.sourceRevision) {
    return;
  }
  const row = toRow(primitives);
  if (existing === undefined) {
    await trx.insertInto('analytics_samples').values(row).execute();
    return;
  }
  await trx
    .updateTable('analytics_samples')
    .set(row)
    .where('result_id', '=', primitives.resultId)
    .execute();
}

function toRow(primitives: AnalyticsSamplePrimitives): AnalyticsSampleRow {
  return {
    result_id: primitives.resultId,
    benchmark_id: primitives.benchmarkId,
    benchmark_started_at: primitives.benchmarkStartedAt,
    model_id: primitives.modelId,
    provider_id: primitives.providerId,
    provider_name_snapshot: primitives.providerNameSnapshot,
    model_display_name_snapshot: primitives.modelDisplayNameSnapshot,
    status: primitives.status,
    error_category: primitives.errorCategory,
    ttft_ms: primitives.ttftMs,
    total_ms: primitives.totalMs,
    generation_tps: primitives.generationTps,
    input_tokens: primitives.inputTokens,
    output_tokens: primitives.outputTokens,
    estimated_cost_usd: primitives.estimatedCostUsd,
    cost_state: primitives.costState,
    source_revision: primitives.sourceRevision,
    projected_at: primitives.projectedAt,
  };
}

function toSample(row: AnalyticsSampleRow): AnalyticsSample {
  return AnalyticsSample.fromPrimitives({
    resultId: row.result_id,
    benchmarkId: row.benchmark_id,
    benchmarkStartedAt: row.benchmark_started_at,
    modelId: row.model_id,
    providerId: row.provider_id,
    providerNameSnapshot: row.provider_name_snapshot,
    modelDisplayNameSnapshot: row.model_display_name_snapshot,
    status: row.status as AnalyticsSamplePrimitives['status'],
    errorCategory: row.error_category,
    ttftMs: row.ttft_ms,
    totalMs: row.total_ms,
    generationTps: row.generation_tps,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    estimatedCostUsd: row.estimated_cost_usd,
    costState: row.cost_state as AnalyticsSamplePrimitives['costState'],
    sourceRevision: row.source_revision,
    projectedAt: row.projected_at,
  });
}
