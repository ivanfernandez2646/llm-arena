import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import type { Database as DatabaseTables } from './Database';

export interface CreateDatabaseOptions {
  databasePath: string;
}

const EXPECTED_PRAGMAS = {
  foreign_keys: 1,
  busy_timeout: 5000,
  synchronous: 1,
} as const;

function readPragma(connection: Database.Database, pragma: string): string | number {
  const value = connection.pragma(pragma, { simple: true }) as string | number;
  if (value === undefined || value === null || value === '') {
    throw new Error(`Pragma ${pragma} could not be read`);
  }
  return value;
}

export function createDatabase({ databasePath }: CreateDatabaseOptions): Kysely<DatabaseTables> {
  mkdirSync(dirname(databasePath), { recursive: true });

  const connection = new Database(databasePath);

  connection.pragma('foreign_keys = ON');
  connection.pragma('journal_mode = WAL');
  connection.pragma('busy_timeout = 5000');
  connection.pragma('synchronous = NORMAL');

  // The pragmas are verified, not assumed: WAL may be refused by the filesystem.
  const effectiveJournalMode = String(readPragma(connection, 'journal_mode')).toLowerCase();
  if (effectiveJournalMode !== 'wal') {
    connection.close();
    throw new Error(`journal_mode = WAL was refused; the database reports ${effectiveJournalMode}`);
  }
  for (const [pragma, expected] of Object.entries(EXPECTED_PRAGMAS)) {
    const effective = readPragma(connection, pragma);
    if (Number(effective) !== expected) {
      connection.close();
      throw new Error(`Pragma ${pragma} is ${effective}, expected ${expected}`);
    }
  }

  return new Kysely<DatabaseTables>({
    dialect: new SqliteDialect({ database: connection }),
  });
}
