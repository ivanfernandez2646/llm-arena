import type { Kysely } from 'kysely';
import type { Database } from '../../../../shared/infrastructure/persistence/sqlite/Database';
import { Provider, type ProviderPrimitives } from '../../../domain/Provider';
import type { ProviderRepository } from '../../../domain/ProviderRepository';

export class SqliteProviderRepository implements ProviderRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async findActive(): Promise<Provider[]> {
    const rows = await this.db
      .selectFrom('providers')
      .selectAll()
      .where('active', '=', 1)
      .orderBy('name')
      .execute();

    return rows.map((row) =>
      Provider.fromPrimitives({
        id: row.id,
        name: row.name,
        baseUrl: row.base_url,
        apiKeyEnv: row.api_key_env,
        sendSessionHeader: row.send_session_header === 1,
        active: row.active === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }),
    );
  }
}
