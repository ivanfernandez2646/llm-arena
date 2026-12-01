import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import { SqliteProviderRepository } from '../../../../../../../src/contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository';
import type { Database } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-repository-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let repository: SqliteProviderRepository;

beforeEach(async () => {
  db = createDatabase({ databasePath: path.join(directory, `${crypto.randomUUID()}.sqlite`) });
  await createMigrator(db).migrateToLatest();
  repository = new SqliteProviderRepository(db);
});

afterEach(async () => {
  await db.destroy();
});

type InsertableProvider = {
  id: string;
  name: string;
  base_url: string;
  protocol: string;
  api_key_env: string;
  send_session_header: 0 | 1;
  active: 0 | 1;
  created_at: string;
  updated_at: string;
};

function providerRow(overrides: Partial<InsertableProvider> = {}): InsertableProvider {
  return {
    id: crypto.randomUUID(),
    name: 'OpenRouter',
    base_url: 'https://openrouter.ai/api/v1',
    protocol: 'openai_chat_completions',
    api_key_env: 'OPENROUTER_API_KEY',
    send_session_header: 0,
    active: 1,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('SqliteProviderRepository.findActive', () => {
  it('returns an empty array on an empty table', async () => {
    expect(await repository.findActive()).toEqual([]);
  });

  it('excludes inactive rows', async () => {
    await db.insertInto('providers').values(providerRow()).execute();
    await db
      .insertInto('providers')
      .values(providerRow({ id: crypto.randomUUID(), name: 'Inactive Provider', active: 0 }))
      .execute();

    const providers = await repository.findActive();
    expect(providers).toHaveLength(1);
    expect(providers[0]?.toPrimitives().name).toBe('OpenRouter');
  });

  it('orders rows by name', async () => {
    await db.insertInto('providers').values(providerRow({ name: 'Zeta AI' })).execute();
    await db
      .insertInto('providers')
      .values(providerRow({ id: crypto.randomUUID(), name: 'Alpha AI' }))
      .execute();
    await db
      .insertInto('providers')
      .values(providerRow({ id: crypto.randomUUID(), name: 'Midway' }))
      .execute();

    const names = (await repository.findActive()).map((p) => p.toPrimitives().name);
    expect(names).toEqual(['Alpha AI', 'Midway', 'Zeta AI']);
  });

  it('maps send_session_header to a boolean', async () => {
    await db.insertInto('providers').values(providerRow({ send_session_header: 1 })).execute();

    const provider = (await repository.findActive())[0];
    expect(provider?.toPrimitives().sendSessionHeader).toBe(true);
  });
});
