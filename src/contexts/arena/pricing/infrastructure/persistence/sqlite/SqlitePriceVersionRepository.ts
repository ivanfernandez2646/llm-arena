import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { PriceVersion, type PriceVersionPrimitives } from '../../../domain/PriceVersion';
import type { PriceVersionRepository } from '../../../domain/PriceVersionRepository';

export class SqlitePriceVersionRepository implements PriceVersionRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async save(version: PriceVersion): Promise<void> {
    const primitives = version.toPrimitives();
    await this.db
      .insertInto('model_prices')
      .values({
        id: primitives.id,
        model_id: primitives.modelId,
        input_usd_per_million: primitives.inputUsdPerMillion,
        output_usd_per_million: primitives.outputUsdPerMillion,
        effective_from: primitives.effectiveFrom,
        source_url: primitives.sourceUrl,
        note: primitives.note,
        created_at: primitives.createdAt,
      })
      .execute();
  }

  async findApplicable(modelId: string, at: string): Promise<PriceVersion | null> {
    const row = await this.db
      .selectFrom('model_prices')
      .selectAll()
      .where('model_id', '=', modelId)
      .where('effective_from', '<=', at)
      .orderBy('effective_from', 'desc')
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirst();

    return row ? PriceVersion.fromPrimitives(toPrimitives(row)) : null;
  }

  async searchByModel(modelId: string): Promise<PriceVersion[]> {
    const rows = await this.db
      .selectFrom('model_prices')
      .selectAll()
      .where('model_id', '=', modelId)
      .orderBy('effective_from', 'desc')
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .execute();

    return rows.map((row) => PriceVersion.fromPrimitives(toPrimitives(row)));
  }
}

function toPrimitives(row: {
  id: string;
  model_id: string;
  input_usd_per_million: string;
  output_usd_per_million: string;
  effective_from: string;
  source_url: string | null;
  note: string | null;
  created_at: string;
}): PriceVersionPrimitives {
  return {
    id: row.id,
    modelId: row.model_id,
    inputUsdPerMillion: row.input_usd_per_million,
    outputUsdPerMillion: row.output_usd_per_million,
    effectiveFrom: row.effective_from,
    sourceUrl: row.source_url,
    note: row.note,
    createdAt: row.created_at,
  };
}
