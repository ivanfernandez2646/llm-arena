import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Kysely } from 'kysely';
import { createDatabase } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Database } from '../../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { SqlitePriceVersionRepository } from '../../../../../../../src/contexts/arena/pricing/infrastructure/persistence/sqlite/SqlitePriceVersionRepository';
import { PriceVersionMother } from '../../../domain/PriceVersion.mother';
import { seed } from '../../../../../../../seeds/0001_catalog';

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-price-repository-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let repository: SqlitePriceVersionRepository;
let modelId: string;

beforeEach(async () => {
  db = createDatabase({ databasePath: path.join(directory, `${crypto.randomUUID()}.sqlite`) });
  await createMigrator(db).migrateToLatest();
  repository = new SqlitePriceVersionRepository(db);

  const providerId = crypto.randomUUID();
  await db
    .insertInto('providers')
    .values({
      id: providerId,
      name: 'Price Fixture Host',
      base_url: 'https://openrouter.ai/api/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'OPENROUTER_API_KEY',
      send_session_header: 0,
      active: 1,
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    })
    .execute();

  modelId = crypto.randomUUID();
  await db
    .insertInto('models')
    .values({
      id: modelId,
      provider_id: providerId,
      display_name: 'GPT mini',
      external_model_id: 'gpt-5-mini',
      active: 1,
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    })
    .execute();
});

afterEach(async () => {
  await db.destroy();
});

describe('migration 0003_create_model_prices', () => {
  it('records all three migrations when applying to the latest', async () => {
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

describe('SqlitePriceVersionRepository.save and searchByModel', () => {
  it('persists a version and reads it back with the exact decimal strings', async () => {
    const version = PriceVersionMother.create({
      modelId,
      inputUsdPerMillion: '0.000001',
      outputUsdPerMillion: '12.50',
      sourceUrl: 'https://example.com/pricing',
      note: 'initial',
    });
    await repository.save(version);

    const rows = await db.selectFrom('model_prices').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.input_usd_per_million).toBe('0.000001');
    expect(rows[0]!.output_usd_per_million).toBe('12.5');

    const found = (await repository.searchByModel(modelId))[0]!;
    expect(found.toPrimitives()).toEqual(version.toPrimitives());
  });

  it('survives close and reopen with exact decimal strings', async () => {
    const reopenPath = path.join(directory, `${crypto.randomUUID()}-reopen.sqlite`);
    const first = createDatabase({ databasePath: reopenPath });
    try {
      await createMigrator(first).migrateToLatest();
      const firstRepository = new SqlitePriceVersionRepository(first);

      const providerId = crypto.randomUUID();
      await first.insertInto('providers').values({
        id: providerId,
        name: 'Reopen Host',
        base_url: 'https://example.com/v1',
        protocol: 'openai_chat_completions',
        api_key_env: 'REOPEN_KEY',
        send_session_header: 0,
        active: 1,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      }).execute();
      const reopenModelId = crypto.randomUUID();
      await first.insertInto('models').values({
        id: reopenModelId,
        provider_id: providerId,
        display_name: 'Reopen model',
        external_model_id: 'reopen-model',
        active: 1,
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      }).execute();

      const version = PriceVersionMother.create({
        modelId: reopenModelId,
        inputUsdPerMillion: '123.456789012345678',
        outputUsdPerMillion: '0',
      });
      await firstRepository.save(version);
      await first.destroy();

      const reopened = createDatabase({ databasePath: reopenPath });
      try {
        const found = (
          await new SqlitePriceVersionRepository(reopened).searchByModel(reopenModelId)
        )[0]!;
        expect(found.toPrimitives()).toEqual(version.toPrimitives());
      } finally {
        await reopened.destroy();
      }
    } finally {
      await first.destroy().catch(() => undefined);
    }
  });

  it('rejects a price for a missing model through the foreign key', async () => {
    await expect(
      repository.save(PriceVersionMother.create({ modelId: crypto.randomUUID() })),
    ).rejects.toThrow(/FOREIGN KEY/);
  });

  it('blocks deleting a model referenced by a price (ON DELETE RESTRICT)', async () => {
    await repository.save(PriceVersionMother.create({ modelId }));

    await expect(db.deleteFrom('models').where('id', '=', modelId).execute()).rejects.toThrow(
      /FOREIGN KEY/,
    );
    expect(await repository.searchByModel(modelId)).toHaveLength(1);
  });

  it('returns versions newest effective_from first with the documented tie-break', async () => {
    await repository.save(
      PriceVersionMother.create({
        modelId,
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    await repository.save(
      PriceVersionMother.create({
        modelId,
        effectiveFrom: '2026-06-01T00:00:00.000Z',
        createdAt: '2026-06-01T00:00:00.000Z',
      }),
    );
    const latest = PriceVersionMother.create({
      modelId,
      effectiveFrom: '2026-12-01T00:00:00.000Z',
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    await repository.save(latest);

    const found = await repository.searchByModel(modelId);
    expect(found[0]!.toPrimitives().id).toBe(latest.toPrimitives().id);
    expect(found).toHaveLength(3);
  });

  it('scopes results to one model', async () => {
    await repository.save(PriceVersionMother.create({ modelId }));

    expect(await repository.searchByModel(crypto.randomUUID())).toEqual([]);
  });
});

describe('SqlitePriceVersionRepository.findApplicable', () => {
  it('returns the expected row for a multi-version fixture', async () => {
    await repository.save(
      PriceVersionMother.create({
        modelId,
        inputUsdPerMillion: '1',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      }),
    );
    const applicable = PriceVersionMother.create({
      modelId,
      inputUsdPerMillion: '5',
      effectiveFrom: '2026-06-01T00:00:00.000Z',
    });
    await repository.save(applicable);
    await repository.save(
      PriceVersionMother.create({
        modelId,
        inputUsdPerMillion: '9',
        effectiveFrom: '2027-01-01T00:00:00.000Z',
      }),
    );

    const result = await repository.findApplicable(modelId, '2026-12-01T00:00:00.000Z');
    expect(result?.toPrimitives().id).toBe(applicable.toPrimitives().id);
  });

  it('never applies a future-dated version retroactively', async () => {
    await repository.save(
      PriceVersionMother.create({ modelId, effectiveFrom: '2027-01-01T00:00:00.000Z' }),
    );

    expect(await repository.findApplicable(modelId, '2026-12-01T00:00:00.000Z')).toBeNull();
  });

  it('resolves duplicate effective_from by latest created_at, then highest id', async () => {
    await repository.save(
      PriceVersionMother.create({
        id: '00000000-0000-4000-8000-000000000001',
        modelId,
        effectiveFrom: '2026-12-01T10:00:00.000Z',
        createdAt: '2026-12-01T09:00:00.000Z',
        outputUsdPerMillion: '1',
      }),
    );
    await repository.save(
      PriceVersionMother.create({
        id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        modelId,
        effectiveFrom: '2026-12-01T10:00:00.000Z',
        createdAt: '2026-12-01T09:00:00.000Z',
        outputUsdPerMillion: '8',
      }),
    );

    const result = await repository.findApplicable(modelId, '2026-12-01T10:00:00.000Z');
    expect(result?.toPrimitives().outputUsdPerMillion).toBe('8');
  });

  it('returns null for a model without versions', async () => {
    expect(await repository.findApplicable(modelId, '2026-12-01T00:00:00.000Z')).toBeNull();
  });
});

describe('seeds and operator-entered prices', () => {
  it('running the catalog seed twice does not duplicate or overwrite an operator price', async () => {
    const version = PriceVersionMother.create({
      modelId,
      inputUsdPerMillion: '7',
      outputUsdPerMillion: '3',
    });
    await repository.save(version);

    await seed(db as unknown as Kysely<unknown>);
    await seed(db as unknown as Kysely<unknown>);

    const rows = await db.selectFrom('model_prices').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.input_usd_per_million).toBe('7');
    expect(rows[0]!.id).toBe(version.toPrimitives().id);
  });
});
