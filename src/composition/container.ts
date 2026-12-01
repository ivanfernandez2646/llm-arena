import type { Kysely } from 'kysely';
import { loadConfig, type Config } from '../contexts/arena/shared/infrastructure/config/Config';
import { createDatabase } from '../contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import type { Database } from '../contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { ActiveProvidersFinder } from '../contexts/arena/catalog/application/find/ActiveProvidersFinder';
import { SqliteProviderRepository } from '../contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository';

export interface Container {
  config: Config;
  db: Kysely<Database>;
  activeProvidersFinder: ActiveProvidersFinder;
  close(): Promise<void>;
}

export interface ContainerDependencies {
  config?: Config;
  db?: Kysely<Database>;
}

export async function createContainer(dependencies: ContainerDependencies = {}): Promise<Container> {
  const config = dependencies.config ?? loadConfig();
  const db = dependencies.db ?? createDatabase({ databasePath: config.databasePath });

  const providerRepository = new SqliteProviderRepository(db);

  return {
    config,
    db,
    activeProvidersFinder: new ActiveProvidersFinder(providerRepository),
    close: async () => {
      await db.destroy();
    },
  };
}

let containerPromise: Promise<Container> | null = null;

// Lazily initialised so importing a page never opens the database at module load.
export function getContainer(): Promise<Container> {
  containerPromise ??= createContainer();
  return containerPromise;
}

export function resetContainerForTests(): void {
  containerPromise = null;
}
