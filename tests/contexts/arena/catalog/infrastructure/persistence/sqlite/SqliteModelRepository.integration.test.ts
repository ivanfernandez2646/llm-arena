import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { SqliteModelRepository } from '../../../../../../../src/contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteModelRepository';
import { ModelDisplayName } from '../../../../../../../src/contexts/arena/catalog/domain/ModelDisplayName';
import { ModelMother } from '../../../domain/Model.mother';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-model-repository-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let repository: SqliteModelRepository;
let providerId: string;

beforeEach(async () => {
  db = createDatabase({ databasePath: path.join(directory, `${crypto.randomUUID()}.sqlite`) });
  await createMigrator(db).migrateToLatest();
  repository = new SqliteModelRepository(db);

  providerId = crypto.randomUUID();
  await db
    .insertInto('providers')
    .values({
      id: providerId,
      name: 'OpenRouter',
      base_url: 'https://openrouter.ai/api/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'OPENROUTER_API_KEY',
      send_session_header: 0,
      active: 1,
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    })
    .execute();
});

afterEach(async () => {
  await db.destroy();
});

describe('SqliteModelRepository.search', () => {
  it('returns an empty array on an empty table', async () => {
    expect(await repository.search(null, true)).toEqual([]);
  });

  it('excludes inactive rows unless includeInactive is true', async () => {
    await repository.save(ModelMother.create({ providerId }));
    await repository.save(ModelMother.create({ providerId, active: false }));

    expect(await repository.search(providerId, false)).toHaveLength(1);
    expect(await repository.search(providerId, true)).toHaveLength(2);
    expect(await repository.search(null, true)).toHaveLength(2);
  });

  it('filters by provider when one is given', async () => {
    await repository.save(ModelMother.create({ providerId }));

    const otherProvider = crypto.randomUUID();
    await db
      .insertInto('providers')
      .values({
        id: otherProvider,
        name: 'Other',
        base_url: 'https://example.com/v1',
        protocol: 'openai_chat_completions',
        api_key_env: 'OTHER_KEY',
        send_session_header: 0,
        active: 1,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      })
      .execute();

    expect(await repository.search(providerId, true)).toHaveLength(1);
    expect(await repository.search(otherProvider, true)).toEqual([]);
  });

  it('orders rows by display_name', async () => {
    await repository.save(ModelMother.create({ providerId, displayName: 'Zeta Model' }));
    await repository.save(ModelMother.create({ providerId, displayName: 'Alpha Model' }));

    const names = (await repository.search(providerId, true)).map((m) =>
      m.toPrimitives().displayName,
    );
    expect(names).toEqual(['Alpha Model', 'Zeta Model']);
  });
});

describe('SqliteModelRepository.save and find', () => {
  it('persists a created model and reads it back with identical primitives', async () => {
    const model = ModelMother.create({ providerId });
    await repository.save(model);

    const found = await repository.find(model.toPrimitives().id);
    expect(found?.toPrimitives()).toEqual(model.toPrimitives());
  });

  it('returns null for an unknown id', async () => {
    expect(await repository.find(crypto.randomUUID())).toBeNull();
  });

  it('updates an existing row by id without duplicating it', async () => {
    const model = ModelMother.create({ providerId, displayName: 'Original' });
    await repository.save(model);

    const updated = model.update(
      { displayName: ModelDisplayName.fromValue('Renamed model') },
      '2026-12-02T11:00:00.000Z',
    );
    await repository.save(updated);

    const rows = await db.selectFrom('models').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect((await repository.find(updated.toPrimitives().id))?.toPrimitives().active).toBe(true);
  });

  it('rejects a duplicate (provider_id, external_model_id) through the unique index', async () => {
    await repository.save(ModelMother.create({ providerId, externalModelId: 'gpt-5-mini' }));

    await expect(
      repository.save(
        ModelMother.create({
          id: crypto.randomUUID(),
          providerId,
          externalModelId: 'gpt-5-mini',
        }),
      ),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('rejects a model whose provider does not exist through the foreign key', async () => {
    await expect(
      repository.save(ModelMother.create({ providerId: crypto.randomUUID() })),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('blocks deleting a provider referenced by a model (ON DELETE RESTRICT)', async () => {
    const model = ModelMother.create({ providerId });
    await repository.save(model);

    await expect(db.deleteFrom('providers').where('id', '=', providerId).execute()).rejects.toThrow(
      /FOREIGN KEY/,
    );
    expect(await repository.find(model.toPrimitives().id)).not.toBeNull();
  });

  it('rejects an active value outside 0 and 1 through the CHECK constraint', async () => {
    const model = ModelMother.create({ providerId });
    const primitives = model.toPrimitives();
    await expect(
      db
        .insertInto('models')
        .values({
          id: primitives.id,
          provider_id: primitives.providerId,
          display_name: primitives.displayName,
          external_model_id: primitives.externalModelId,
          active: 2 as 0 | 1,
          created_at: primitives.createdAt,
          updated_at: primitives.updatedAt,
        })
        .execute(),
    ).rejects.toThrow();
  });
});

describe('SqliteModelRepository.existsByExternalId', () => {
  it('finds an existing external model ID for the same provider', async () => {
    const model = ModelMother.create({ providerId, externalModelId: 'gpt-5-mini' });
    await repository.save(model);

    expect(await repository.existsByExternalId(providerId, 'gpt-5-mini')).toBe(true);
    expect(await repository.existsByExternalId(providerId, 'other-model')).toBe(false);
  });

  it('is scoped per provider', async () => {
    await repository.save(ModelMother.create({ providerId, externalModelId: 'gpt-5-mini' }));

    expect(await repository.existsByExternalId(crypto.randomUUID(), 'gpt-5-mini')).toBe(false);
  });

  it('excludes the given id so a model can keep its own external ID on update', async () => {
    const model = ModelMother.create({ providerId, externalModelId: 'gpt-5-mini' });
    await repository.save(model);

    expect(
      await repository.existsByExternalId(providerId, 'gpt-5-mini', model.toPrimitives().id),
    ).toBe(false);
    expect(
      await repository.existsByExternalId(providerId, 'gpt-5-mini', crypto.randomUUID()),
    ).toBe(true);
  });
});

describe('migration 0002_create_models', () => {
  it('records both migrations when applying to the latest', async () => {
    const fresh = createDatabase({
      databasePath: path.join(directory, `${crypto.randomUUID()}.sqlite`),
    });
    try {
      const { error, results } = await createMigrator(fresh).migrateToLatest();
      expect(error).toBeUndefined();
      expect(results?.map((r) => r.migrationName)).toEqual([
        '0001_create_providers',
        '0002_create_models',
        '0003_create_model_prices',
        '0004_create_benchmarks',
        '0005_create_benchmark_results',
        '0006_create_analytics_samples',
      ]);
      const executed = await fresh.selectFrom('kysely_migration').select('name').execute();
      expect(executed).toHaveLength(6);
    } finally {
      await fresh.destroy();
    }
  });
});
