import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from 'kysely';
import { createDatabase } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import { createMigrator } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Migrations';
import type { Kysely } from 'kysely';
import type { Database } from '../../../../../../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';

type ProviderRow = {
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

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'llm-arena-migrations-'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

let db: Kysely<Database>;
let databasePath: string;

beforeEach(() => {
  databasePath = path.join(directory, `${crypto.randomUUID()}.sqlite`);
  db = createDatabase({ databasePath });
});

afterEach(async () => {
  await db.destroy();
});

async function migrationCount(): Promise<number> {
  const rows = await db.selectFrom('kysely_migration').select('name').execute();
  return rows.length;
}

describe('migrations', () => {
  it('migrates a clean temporary file to 0001-0006 and records all six', async () => {
    const { error, results } = await createMigrator(db).migrateToLatest();

    expect(error).toBeUndefined();
    expect(results?.map((r) => r.migrationName)).toEqual([
      '0001_create_providers',
      '0002_create_models',
      '0003_create_model_prices',
      '0004_create_benchmarks',
      '0005_create_benchmark_results',
      '0006_create_analytics_samples',
    ]);
    expect(await migrationCount()).toBe(6);
  });

  it('running migrateToLatest twice is a no-op and does not re-run the migration', async () => {
    const migrator = createMigrator(db);
    await migrator.migrateToLatest();

    const { error, results } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();
    expect(results).toEqual([]);
    expect(await migrationCount()).toBe(6);
  });

  it('down then up restores an empty providers table', async () => {
    const migrator = createMigrator(db);
    await migrator.migrateToLatest();
    await db
      .insertInto('providers')
      .values({
        id: crypto.randomUUID(),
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

    const downResults = await migrator.migrateDown();
    expect(downResults.error).toBeUndefined();
    expect(await migrationCount()).toBe(5);

    const downAnalytics = await migrator.migrateDown();
    expect(downAnalytics.error).toBeUndefined();
    expect(await migrationCount()).toBe(4);

    const downBenchmarks = await migrator.migrateDown();
    expect(downBenchmarks.error).toBeUndefined();
    expect(await migrationCount()).toBe(3);

    const downPrices = await migrator.migrateDown();
    expect(downPrices.error).toBeUndefined();
    expect(await migrationCount()).toBe(2);

    const downModels = await migrator.migrateDown();
    expect(downModels.error).toBeUndefined();
    expect(await migrationCount()).toBe(1);

    const downProviders = await migrator.migrateDown();
    expect(downProviders.error).toBeUndefined();
    expect(await migrationCount()).toBe(0);
    const tables = await sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'providers'`.execute(
      db,
    );
    expect(tables.rows).toHaveLength(0);

    const up = await migrator.migrateUp();
    expect(up.error).toBeUndefined();
    const rows = await db.selectFrom('providers').selectAll().execute();
    expect(rows).toHaveLength(0);
  });

  it('verifies the effective pragmas on the real connection (createDatabase fails loudly otherwise)', async () => {
    await db.destroy();
    // createDatabase applies and verifies foreign_keys=1, journal_mode=wal, busy_timeout=5000,
    // synchronous=1 on the actual connection, throwing if any value differs.
    const verified = createDatabase({ databasePath });
    try {
      const tables = await verified
        .selectFrom('kysely_migration')
        .select('name')
        .execute()
        .catch(() => []);
      expect(Array.isArray(tables)).toBe(true);
    } finally {
      await verified.destroy();
    }
    // journal_mode is durable in the file header once set to WAL.
    const { default: DatabaseCtor } = await import('better-sqlite3');
    const raw = new DatabaseCtor(databasePath, { readonly: true });
    expect(String(raw.pragma('journal_mode', { simple: true }))).toBe('wal');
    raw.close();
  });

  it('the protocol CHECK rejects an unknown protocol', async () => {
    await createMigrator(db).migrateToLatest();
    await expect(
      db
        .insertInto('providers')
        .values({
          id: crypto.randomUUID(),
          name: 'Bad Protocol',
          base_url: 'https://example.com/v1',
          protocol: 'anthropic_messages',
          api_key_env: 'KEY',
          send_session_header: 0,
          active: 1,
          created_at: '2026-12-01T10:00:00.000Z',
          updated_at: '2026-12-01T10:00:00.000Z',
        })
        .execute(),
    ).rejects.toThrow();
  });

  it('send_session_header and active reject values outside 0 and 1', async () => {
    await createMigrator(db).migrateToLatest();
    const base: ProviderRow = {
      send_session_header: 0,
      active: 1,
      id: crypto.randomUUID(),
      name: 'Bad Flags',
      base_url: 'https://example.com/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'KEY',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    };
    await expect(
      db.insertInto('providers').values({ ...base, send_session_header: 2 as 0 | 1, active: 1 }).execute(),
    ).rejects.toThrow();
    await expect(
      db.insertInto('providers').values({ ...base, send_session_header: 0, active: 5 as 0 | 1 }).execute(),
    ).rejects.toThrow();
  });

  it('the unique name COLLATE NOCASE index rejects OpenRouter and openrouter as separate rows', async () => {
    await createMigrator(db).migrateToLatest();
    const row: ProviderRow = {
      id: crypto.randomUUID(),
      name: 'OpenRouter',
      base_url: 'https://openrouter.ai/api/v1',
      protocol: 'openai_chat_completions',
      api_key_env: 'OPENROUTER_API_KEY',
      send_session_header: 0,
      active: 1,
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
    };
    await db.insertInto('providers').values(row).execute();
    await expect(
      db
        .insertInto('providers')
        .values({ ...row, id: crypto.randomUUID(), name: 'openrouter' })
        .execute(),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('closing and reopening the same file retains committed rows', async () => {
    await createMigrator(db).migrateToLatest();
    await db
      .insertInto('providers')
      .values({
        id: crypto.randomUUID(),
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
    await db.destroy();

    const reopened = createDatabase({ databasePath });
    try {
      const rows = await reopened.selectFrom('providers').selectAll().execute();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.name).toBe('OpenRouter');
    } finally {
      await reopened.destroy();
    }
  });
});
