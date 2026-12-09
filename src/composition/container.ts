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
import { InMemoryAsyncEventBus } from '../contexts/arena/shared/infrastructure/eventBus/inMemory/InMemoryAsyncEventBus';
import type { EventBus } from '../contexts/arena/shared/domain/eventBus/EventBus';
import type { Clock } from '../contexts/arena/shared/domain/Clock';
import type { UuidGenerator } from '../contexts/arena/shared/domain/UuidGenerator';
import { SqliteBenchmarkRepository } from '../contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteBenchmarkRepository';
import { SqliteTerminalBenchmarkSampleQuery } from '../contexts/arena/benchmarking/infrastructure/persistence/sqlite/SqliteTerminalBenchmarkSampleQuery';
import { TerminalBenchmarkSamplesFinder } from '../contexts/arena/benchmarking/application/find/TerminalBenchmarkSamplesFinder';
import { SqliteAnalyticsSampleRepository } from '../contexts/arena/analytics/infrastructure/persistence/sqlite/SqliteAnalyticsSampleRepository';
import { ResultSampleProjector } from '../contexts/arena/analytics/application/project/ResultSampleProjector';
import { AnalyticsProjectionRebuilder } from '../contexts/arena/analytics/application/rebuild/AnalyticsProjectionRebuilder';
import { ModelAggregatesSearcher } from '../contexts/arena/analytics/application/search/ModelAggregatesSearcher';
import { OpenAiChatCompletionsGateway } from '../contexts/arena/benchmarking/infrastructure/gateway/openai/OpenAiChatCompletionsGateway';
import { BenchmarkProgressLogger } from '../contexts/arena/benchmarking/infrastructure/logging/BenchmarkProgressLogger';
import { SseHub } from '../contexts/arena/benchmarking/infrastructure/eventBus/SseHub';
import { SsePublisher } from '../contexts/arena/benchmarking/infrastructure/eventBus/SsePublisher';
import { AttemptRunner } from '../contexts/arena/benchmarking/application/run/AttemptRunner';
import { AttemptScheduler } from '../contexts/arena/benchmarking/application/run/AttemptScheduler';
import { ResultCompleter } from '../contexts/arena/benchmarking/application/complete/ResultCompleter';
import { BenchmarkStarter } from '../contexts/arena/benchmarking/application/start/BenchmarkStarter';
import { BenchmarkFinder } from '../contexts/arena/benchmarking/application/find/BenchmarkFinder';
import { BenchmarkLister } from '../contexts/arena/benchmarking/application/find/BenchmarkLister';
import { InterruptedBenchmarksRecoverer } from '../contexts/arena/benchmarking/application/recover/InterruptedBenchmarksRecoverer';
import { registerGracefulShutdown } from './gracefulShutdown';
import { CostEstimator } from '../contexts/arena/pricing/application/calculate/CostEstimator';

export interface Container {
  config: Config;
  db: Kysely<Database>;
  eventBus: InMemoryAsyncEventBus;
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
  benchmarkRepository: SqliteBenchmarkRepository;
  analyticsSampleRepository: SqliteAnalyticsSampleRepository;
  modelAggregatesSearcher: ModelAggregatesSearcher;
  chatCompletionsGateway: OpenAiChatCompletionsGateway;
  attemptRunner: AttemptRunner;
  attemptScheduler: AttemptScheduler;
  sseHub: SseHub;
  ssePublisher: SsePublisher;
  resultCompleter: ResultCompleter;
  benchmarkStarter: BenchmarkStarter;
  benchmarkFinder: BenchmarkFinder;
  benchmarkLister: BenchmarkLister;
  interruptedBenchmarksRecoverer: InterruptedBenchmarksRecoverer;
  terminalBenchmarkSamplesFinder: TerminalBenchmarkSamplesFinder;
  analyticsProjectionRebuilder: AnalyticsProjectionRebuilder;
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
  const benchmarkRepository = new SqliteBenchmarkRepository(db);
  const analyticsSampleRepository = new SqliteAnalyticsSampleRepository(db);

  // Operator ordering is explicit: migrations stay a manual pre-step (npm run db:migrate),
  // then startup recovery reconciles non-terminal work before any request is handled.
  const interruptedBenchmarksRecoverer = new InterruptedBenchmarksRecoverer(benchmarkRepository, clock);
  await interruptedBenchmarksRecoverer.execute();
  const terminalBenchmarkSamplesFinder = new TerminalBenchmarkSamplesFinder(new SqliteTerminalBenchmarkSampleQuery(db));
  const analyticsProjectionRebuilder = new AnalyticsProjectionRebuilder({
    finder: terminalBenchmarkSamplesFinder,
    repository: analyticsSampleRepository,
    clock,
  });
  await analyticsProjectionRebuilder.execute();

  const credentialConfigured = (apiKeyEnv: string): boolean => {
    const value = environment[apiKeyEnv];
    return typeof value === 'string' && value.trim().length > 0;
  };

  const eventBus = new InMemoryAsyncEventBus();
  const chatCompletionsGateway = new OpenAiChatCompletionsGateway({
    clock,
    appVersion: config.appVersion,
    environment,
  });
  const resultCompleter = new ResultCompleter({
    repository: benchmarkRepository,
    costEstimator: new CostEstimator(),
    eventBus,
    clock,
  });
  const attemptRunner = new AttemptRunner({
    gateway: chatCompletionsGateway,
    repository: benchmarkRepository,
    clock,
    eventBus,
    resultCompleter,
    onUnhandledFailure: (context, error) => {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'benchmark attempt failed unexpectedly',
          benchmarkId: context.benchmarkId,
          resultId: context.resultId,
          reason: describeError(error),
        }),
      );
    },
  });
  const attemptScheduler = new AttemptScheduler({
    attemptRunner,
    dispatchConcurrency: config.dispatchConcurrency,
  });
  const sseHub = new SseHub(config.sseHeartbeatMs);
  const ssePublisher = new SsePublisher({ hub: sseHub });
  eventBus.subscribe(ssePublisher);
  eventBus.subscribe(new BenchmarkProgressLogger());
  eventBus.subscribe(new ResultSampleProjector({ repository: analyticsSampleRepository, clock }));

  return {
    config,
    db,
    eventBus,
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
    benchmarkRepository,
    analyticsSampleRepository,
    modelAggregatesSearcher: new ModelAggregatesSearcher(analyticsSampleRepository),
    chatCompletionsGateway,
    attemptRunner,
    attemptScheduler,
    sseHub,
    ssePublisher,
    resultCompleter,
    benchmarkStarter: new BenchmarkStarter({
      modelFinder: new ModelFinder(modelRepository),
      providerFinder: new ProviderFinder(providerRepository),
      applicablePriceFinder: new ApplicablePriceFinder(priceVersionRepository),
      benchmarkRepository,
      uuidGenerator,
      clock,
      eventBus,
      attemptScheduler,
    }),
    benchmarkFinder: new BenchmarkFinder(benchmarkRepository),
    benchmarkLister: new BenchmarkLister(benchmarkRepository),
    interruptedBenchmarksRecoverer,
    terminalBenchmarkSamplesFinder,
    analyticsProjectionRebuilder,
    credentialConfigured,
    close: async () => {
      await db.destroy();
    },
  };
}

let containerPromise: Promise<Container> | null = null;

// Lazily initialised so importing a page never opens the database at module load.
export function getContainer(): Promise<Container> {
  containerPromise ??= createContainer().then((container) => {
    registerGracefulShutdown(container);
    return container;
  });
  return containerPromise;
}

export function resetContainerForTests(): void {
  containerPromise = null;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return JSON.stringify(error, (_key, value) =>
    value instanceof Error ? { name: value.name, message: value.message } : value,
  );
}
