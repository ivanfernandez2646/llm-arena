import type { Kysely } from 'kysely';
import { loadConfig, type Config } from '../contexts/arena/shared/infrastructure/config/Config';
import { createDatabase } from '../contexts/arena/shared/infrastructure/persistence/sqlite/KyselyFactory';
import type { Database } from '../contexts/arena/shared/infrastructure/persistence/sqlite/Database';
import { ActiveProvidersFinder } from '../contexts/arena/catalog/application/find/ActiveProvidersFinder';
import { CatalogFinder } from '../contexts/arena/catalog/application/find/CatalogFinder';
import { ModelCreator } from '../contexts/arena/catalog/application/create/ModelCreator';
import { ModelDeactivator } from '../contexts/arena/catalog/application/deactivate/ModelDeactivator';
import { ModelFinder } from '../contexts/arena/catalog/application/find/ModelFinder';
import { ModelSearcher } from '../contexts/arena/catalog/application/search/ModelSearcher';
import { ModelUpdater } from '../contexts/arena/catalog/application/update/ModelUpdater';
import { ProviderCreator } from '../contexts/arena/catalog/application/create/ProviderCreator';
import { ProviderDeactivator } from '../contexts/arena/catalog/application/deactivate/ProviderDeactivator';
import { ProviderFinder } from '../contexts/arena/catalog/application/find/ProviderFinder';
import { ProviderSearcher } from '../contexts/arena/catalog/application/search/ProviderSearcher';
import { ProviderUpdater } from '../contexts/arena/catalog/application/update/ProviderUpdater';
import { SqliteModelRepository } from '../contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteModelRepository';
import { SqliteProviderRepository } from '../contexts/arena/catalog/infrastructure/persistence/sqlite/SqliteProviderRepository';
import { PriceVersionCreator } from '../contexts/arena/pricing/application/create/PriceVersionCreator';
import { ApplicablePriceFinder } from '../contexts/arena/pricing/application/find/ApplicablePriceFinder';
import { PriceVersionsFinder } from '../contexts/arena/pricing/application/find/PriceVersionsFinder';
import { SqlitePriceVersionRepository } from '../contexts/arena/pricing/infrastructure/persistence/sqlite/SqlitePriceVersionRepository';
import { SystemClock } from '../contexts/arena/shared/infrastructure/clock/SystemClock';
import { CryptoUuidGenerator } from '../contexts/arena/shared/infrastructure/uuid/CryptoUuidGenerator';
import type { Clock } from '../contexts/arena/shared/domain/Clock';
import type { UuidGenerator } from '../contexts/arena/shared/domain/UuidGenerator';

export interface Container {
  config: Config;
  db: Kysely<Database>;
  activeProvidersFinder: ActiveProvidersFinder;
  catalogFinder: CatalogFinder;
  modelCreator: ModelCreator;
  modelDeactivator: ModelDeactivator;
  modelFinder: ModelFinder;
  modelSearcher: ModelSearcher;
  modelUpdater: ModelUpdater;
  providerCreator: ProviderCreator;
  providerDeactivator: ProviderDeactivator;
  providerFinder: ProviderFinder;
  providerSearcher: ProviderSearcher;
  providerUpdater: ProviderUpdater;
  priceVersionCreator: PriceVersionCreator;
  priceVersionsFinder: PriceVersionsFinder;
  applicablePriceFinder: ApplicablePriceFinder;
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
  const modelRepository = new SqliteModelRepository(db);
  const priceVersionRepository = new SqlitePriceVersionRepository(db);

  const credentialConfigured = (apiKeyEnv: string): boolean => {
    const value = environment[apiKeyEnv];
    return typeof value === 'string' && value.trim().length > 0;
  };

  return {
    config,
    db,
    activeProvidersFinder: new ActiveProvidersFinder(providerRepository),
    catalogFinder: new CatalogFinder(
      providerRepository,
      modelRepository,
      new ApplicablePriceFinder(priceVersionRepository),
      clock,
    ),
    modelCreator: new ModelCreator(modelRepository, providerRepository, uuidGenerator, clock),
    modelDeactivator: new ModelDeactivator(modelRepository, clock),
    modelFinder: new ModelFinder(modelRepository),
    modelSearcher: new ModelSearcher(modelRepository),
    modelUpdater: new ModelUpdater(modelRepository, clock),
    providerCreator: new ProviderCreator(providerRepository, uuidGenerator, clock),
    providerDeactivator: new ProviderDeactivator(providerRepository, clock),
    providerFinder: new ProviderFinder(providerRepository),
    providerSearcher: new ProviderSearcher(providerRepository),
    providerUpdater: new ProviderUpdater(providerRepository, clock),
    priceVersionCreator: new PriceVersionCreator(
      new ModelFinder(modelRepository),
      priceVersionRepository,
      uuidGenerator,
      clock,
    ),
    priceVersionsFinder: new PriceVersionsFinder(priceVersionRepository),
    applicablePriceFinder: new ApplicablePriceFinder(priceVersionRepository),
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
