import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { Model, type ModelPrimitives } from '../../../domain/Model';
import type { ModelRepository } from '../../../domain/ModelRepository';

export class SqliteModelRepository implements ModelRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async search(providerId: string | null, includeInactive: boolean): Promise<Model[]> {
    let query = this.db.selectFrom('models').selectAll();
    if (providerId !== null) {
      query = query.where('provider_id', '=', providerId);
    }
    if (!includeInactive) {
      query = query.where('active', '=', 1);
    }
    const rows = await query.orderBy('display_name').execute();

    return rows.map((row) => Model.fromPrimitives(toPrimitives(row)));
  }

  async find(id: string): Promise<Model | null> {
    const row = await this.db
      .selectFrom('models')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? Model.fromPrimitives(toPrimitives(row)) : null;
  }

  async save(model: Model): Promise<void> {
    const primitives = model.toPrimitives();
    await this.db
      .insertInto('models')
      .values({
        id: primitives.id,
        provider_id: primitives.providerId,
        display_name: primitives.displayName,
        external_model_id: primitives.externalModelId,
        active: primitives.active ? 1 : 0,
        created_at: primitives.createdAt,
        updated_at: primitives.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          display_name: primitives.displayName,
          external_model_id: primitives.externalModelId,
          active: primitives.active ? 1 : 0,
          updated_at: primitives.updatedAt,
        }),
      )
      .execute();
  }

  async existsByExternalId(
    providerId: string,
    externalModelId: string,
    exceptId?: string,
  ): Promise<boolean> {
    // The unique index is case-sensitive here: external IDs are stored exactly
    // as entered after trimming (docs/persistence.md §3.2, spec §5).
    let query = this.db
      .selectFrom('models')
      .select('id')
      .where('provider_id', '=', providerId)
      .where('external_model_id', '=', externalModelId)
      .limit(1);
    if (exceptId !== undefined) {
      query = query.where('id', '!=', exceptId);
    }
    const row = await query.executeTakeFirst();
    return row !== undefined;
  }
}

function toPrimitives(row: {
  id: string;
  provider_id: string;
  display_name: string;
  external_model_id: string;
  active: 0 | 1;
  created_at: string;
  updated_at: string;
}): ModelPrimitives {
  return {
    id: row.id,
    providerId: row.provider_id,
    displayName: row.display_name,
    externalModelId: row.external_model_id,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
