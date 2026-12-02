import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { Provider, type ProviderPrimitives } from '../../../domain/Provider';
import type { ProviderRepository } from '../../../domain/ProviderRepository';

export class SqliteProviderRepository implements ProviderRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async findActive(): Promise<Provider[]> {
    return this.search(false);
  }

  async search(includeInactive: boolean): Promise<Provider[]> {
    let query = this.db.selectFrom('providers').selectAll();
    if (!includeInactive) {
      query = query.where('active', '=', 1);
    }
    const rows = await query.orderBy('name').execute();

    return rows.map((row) => Provider.fromPrimitives(toPrimitives(row)));
  }

  async find(id: string): Promise<Provider | null> {
    const row = await this.db
      .selectFrom('providers')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? Provider.fromPrimitives(toPrimitives(row)) : null;
  }

  async save(provider: Provider): Promise<void> {
    const primitives = provider.toPrimitives();
    await this.db
      .insertInto('providers')
      .values({
        id: primitives.id,
        name: primitives.name,
        base_url: primitives.baseUrl,
        protocol: 'openai_chat_completions',
        api_key_env: primitives.apiKeyEnv,
        send_session_header: primitives.sendSessionHeader ? 1 : 0,
        active: primitives.active ? 1 : 0,
        created_at: primitives.createdAt,
        updated_at: primitives.updatedAt,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          name: primitives.name,
          base_url: primitives.baseUrl,
          api_key_env: primitives.apiKeyEnv,
          send_session_header: primitives.sendSessionHeader ? 1 : 0,
          active: primitives.active ? 1 : 0,
          updated_at: primitives.updatedAt,
        }),
      )
      .execute();
  }

  async existsByName(name: string, exceptId?: string): Promise<boolean> {
    // The unique index is NOCASE but the column comparison is BINARY, so the
    // case-insensitivity is applied explicitly (docs/persistence.md §3.1).
    let query = this.db
      .selectFrom('providers')
      .select('id')
      .where(sql`upper(name)`, '=', name.trim().toUpperCase())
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
  name: string;
  base_url: string;
  api_key_env: string;
  send_session_header: 0 | 1;
  active: 0 | 1;
  created_at: string;
  updated_at: string;
}): ProviderPrimitives {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    apiKeyEnv: row.api_key_env,
    sendSessionHeader: row.send_session_header === 1,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
