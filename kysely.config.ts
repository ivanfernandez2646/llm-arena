import { defineConfig } from 'kysely-ctl';
import { SqliteDialect } from 'kysely';
import Database from 'better-sqlite3';

export default defineConfig({
  dialect: new SqliteDialect({
    database: new Database(process.env.DATABASE_PATH ?? './data/llm-arena.sqlite'),
  }),
  migrations: {
    migrationFolder: 'migrations',
  },
  seeds: {
    seedFolder: 'seeds',
  },
});
