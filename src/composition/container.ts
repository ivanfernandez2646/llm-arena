import type { Kysely } from 'kysely';
import { loadConfig, type Config } from '../contexts/arena/shared/infrastructure/config/Config';
import { createDatabase } from '../contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import type { Database } from '../contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { ActiveProvidersFinder } from '../contexts/arena/catalog/application/find/ActiveProvidersFinder';
import { ProviderCreator } from '../contexts/arena/catalog/application/create/ProviderCreator';
import { ProviderDeactivator } from '../contexts/arena/catalog/application/deactivate/ProviderDeactivator';
import { ProviderFinder } from '../contexts/arena/catalog/application/find/ProviderFinder';
import { ProviderSearcher } from '../contexts/arena/catalog/application/search/ProviderSearcher';
import { ProviderUpdater } from '../contexts/arena/catalog/application/update/ProviderUpdater';
import { SqliteProviderRepository } from '../contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository';
import { SystemClock } from '../contexts/arena/shared/infrastructure/SystemClock';
import { CryptoUuidGenerator } from '../contexts/arena/shared/infrastructure/CryptoUuidGenerator';
import type { Clock } from '../contexts/arena/shared/domain/Clock';
import type { UuidGenerator } from '../contexts/arena/shared/domain/UuidGenerator';

export interface Container {
  config: Config;
  db: Kysely<Database>;
  activeProvidersFinder: ActiveProvidersFinder;
  providerCreator: ProviderCreator;
  providerDeactivator: ProviderDeactivator;
  providerFinder: ProviderFinder;
  providerSearcher: ProviderSearcher;
  providerUpdater: ProviderUpdater;
  credentialConfigured(apiKeyEnv: string): boolean;
  close(): Promise<void>;
}

export interface ContainerDependencies {
  config?: Config;
  db?: Kysely<Database>;
  environment?: Record<string, string | undefined>;
  clock?: Clock;
  uuidGenerator?: UuidGenerator;
}

export async function createContainer(dependencies: ContainerDependencies = {}): Promise<Container> {
  const config = dependencies.config ?? loadConfig();
  const db = dependencies.db ?? createDatabase({ databasePath: config.databasePath });
  const environment = dependencies.environment ?? process.env;
  const clock = dependencies.clock ?? new SystemClock();
  const uuidGenerator = dependencies.uuidGenerator ?? new CryptoUuidGenerator();

  const providerRepository = new SqliteProviderRepository(db);

  const credentialConfigured = (apiKeyEnv: string): boolean => {
    const value = environment[apiKeyEnv];
    return typeof value === 'string' && value.trim().length > 0;
  };

  return {
    config,
    db,
    activeProvidersFinder: new ActiveProvidersFinder(providerRepository),
    providerCreator: new ProviderCreator(providerRepository, uuidGenerator, clock),
    providerDeactivator: new ProviderDeactivator(providerRepository, clock),
    providerFinder: new ProviderFinder(providerRepository),
    providerSearcher: new ProviderSearcher(providerRepository),
    providerUpdater: new ProviderUpdater(providerRepository, clock),
    credentialConfigured,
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
