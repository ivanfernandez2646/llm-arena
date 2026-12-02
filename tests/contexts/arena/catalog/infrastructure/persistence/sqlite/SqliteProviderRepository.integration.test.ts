import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Provider } from '../../../../../../../src/contexts/arena/catalog/domain/Provider';
import { SqliteProviderRepository } from '../../../../../../../src/contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository';
import { ProviderName } from '../../../../../../../src/contexts/arena/catalog/domain/ProviderName';
import { ProviderMother } from '../../../../../../../tests/contexts/arena/catalog/domain/Provider.mother';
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

function providerToSave(): Provider {
  return ProviderMother.create({ name: 'Google AI Studio' });
}

describe('SqliteProviderRepository.save and find', () => {
  it('persists a created provider and reads it back with identical primitives', async () => {
    const provider = providerToSave();
    await repository.save(provider);

    const found = await repository.find(provider.toPrimitives().id);
    expect(found?.toPrimitives()).toEqual(provider.toPrimitives());
  });

  it('returns null for an unknown id', async () => {
    expect(await repository.find(crypto.randomUUID())).toBeNull();
  });

  it('updates an existing row by id without duplicating it', async () => {
    const provider = providerToSave();
    await repository.save(provider);

    const updated = provider.update(
      { name: ProviderName.fromValue('Google AI') },
      '2026-12-02T11:00:00.000Z',
    );
    await repository.save(updated);

    const rows = await db.selectFrom('providers').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect((await repository.find(updated.toPrimitives().id))?.toPrimitives().name).toBe('Google AI');
  });

  it('rejects a duplicate name case-insensitively through the unique index', async () => {
    const provider = providerToSave();
    await repository.save(provider);

    const duplicate = ProviderMother.create({
      id: crypto.randomUUID(),
      name: 'google ai studio',
    });
    await expect(repository.save(duplicate)).rejects.toThrow(/UNIQUE/);
  });
});

describe('SqliteProviderRepository.search and findActive', () => {
  it('search returns active and inactive providers, findActive only active ones', async () => {
    await repository.save(providerToSave());
    await repository.save(
      ProviderMother.create({ id: crypto.randomUUID(), name: 'Inactive', active: false }),
    );

    expect((await repository.search(true))).toHaveLength(2);
    expect((await repository.findActive())).toHaveLength(1);
    expect((await repository.search(false))).toHaveLength(1);
  });

  it('search orders by name', async () => {
    await repository.save(ProviderMother.create({ id: crypto.randomUUID(), name: 'Zeta' }));
    await repository.save(ProviderMother.create({ id: crypto.randomUUID(), name: 'Alpha' }));

    const names = (await repository.search(true)).map((p) => p.toPrimitives().name);
    expect(names).toEqual(['Alpha', 'Zeta']);
  });
});

describe('SqliteProviderRepository.existsByName', () => {
  it('finds an existing name case-insensitively', async () => {
    await repository.save(providerToSave());

    expect(await repository.existsByName('google ai studio')).toBe(true);
    expect(await repository.existsByName('GOOGLE AI STUDIO')).toBe(true);
  });

  it('returns false for an unknown name', async () => {
    expect(await repository.existsByName('OpenRouter')).toBe(false);
  });

  it('excludes the given id so a provider can keep its own name on update', async () => {
    const provider = providerToSave();
    await repository.save(provider);

    expect(await repository.existsByName('Google AI Studio', provider.toPrimitives().id)).toBe(false);
    expect(
      await repository.existsByName('Google AI Studio', crypto.randomUUID()),
    ).toBe(true);
  });
});
