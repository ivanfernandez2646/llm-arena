import { Migrator, FileMigrationProvider } from 'kysely/migration';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { Kysely } from 'kysely';
import type { Database } from './Database';

export function createMigrator(db: Kysely<Database>): Migrator {
  const migrationFolder = path.resolve(process.cwd(), 'migrations');
  return new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder,
    }),
  });
}

export async function pendingMigrationCount(db: Kysely<Database>): Promise<number> {
  const migrations = await createMigrator(db).getMigrations();
  const executed = await db.selectFrom('kysely_migration').select('name').execute();
  const executedNames = new Set(executed.map((row) => row.name));
  return migrations.filter((migration) => !executedNames.has(migration.name)).length;
}
