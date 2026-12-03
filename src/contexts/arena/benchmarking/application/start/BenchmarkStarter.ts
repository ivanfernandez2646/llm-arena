import type { AttemptRunner, AttemptDispatchCommand } from '../run/AttemptRunner';
import type { EventBus } from '../../../shared/domain/eventBus/EventBus';
import type { Clock } from '../../../shared/domain/Clock';
import type { UuidGenerator } from '../../../shared/domain/UuidGenerator';
import type { ModelFinder } from '../../../catalog/application/find/ModelFinder';
import type { ProviderFinder } from '../../../catalog/application/find/ProviderFinder';
import type { ApplicablePriceFinder } from '../../../pricing/application/find/ApplicablePriceFinder';
import { InactiveModel } from '../../../catalog/domain/InactiveModel';
import { InactiveProvider } from '../../../catalog/domain/InactiveProvider';
import { PROVIDER_PROTOCOL } from '../../../catalog/domain/Provider';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import { Benchmark } from '../../domain/Benchmark';
import { BenchmarkId } from '../../domain/BenchmarkId';
import { BenchmarkResult } from '../../domain/BenchmarkResult';
import { BenchmarkResultId } from '../../domain/BenchmarkResultId';
import { CatalogSnapshot } from '../../domain/CatalogSnapshot';
import { CommonSettings } from '../../domain/CommonSettings';
import { InvalidModelSelection } from '../../domain/InvalidModelSelection';
import { PriceSnapshot } from '../../domain/PriceSnapshot';
import { Prompt } from '../../domain/Prompt';

export interface StartBenchmarkCommand {
  prompt: string;
  modelIds: string[];
}

export interface BenchmarkStarterDependencies {
  modelFinder: ModelFinder;
  providerFinder: ProviderFinder;
  applicablePriceFinder: ApplicablePriceFinder;
  benchmarkRepository: BenchmarkRepository;
  uuidGenerator: UuidGenerator;
  clock: Clock;
  eventBus: EventBus;
  attemptRunner: AttemptRunner;
}

export class BenchmarkStarter {
  constructor(private readonly dependencies: BenchmarkStarterDependencies) {}

  async execute(command: StartBenchmarkCommand): Promise<ReturnType<Benchmark['toPrimitives']>> {
    const prompt = Prompt.fromValue(command.prompt);
    if (command.modelIds.length !== 1) {
      throw new InvalidModelSelection('exactly one model ID is supported in this slice');
    }
    const modelId = command.modelIds[0] as string;

    const model = await this.dependencies.modelFinder.execute(modelId);
    if (!model.active) {
      throw new InactiveModel(modelId);
    }
    const provider = await this.dependencies.providerFinder.execute(model.providerId);
    if (!provider.active) {
      throw new InactiveProvider(model.providerId);
    }

    const startedAt = this.dependencies.clock.nowIso();
    const priceVersion = await this.dependencies.applicablePriceFinder.execute({
      modelId,
      at: startedAt,
    });
    const priceSnapshot =
      priceVersion === null
        ? PriceSnapshot.none()
        : PriceSnapshot.fromPrimitives({
            priceId: priceVersion.id.value,
            inputRate: priceVersion.inputUsdPerMillion,
            outputRate: priceVersion.outputUsdPerMillion,
          });
    const catalogSnapshot = CatalogSnapshot.fromPrimitives({
      providerName: provider.name,
      providerProtocol: PROVIDER_PROTOCOL,
      modelDisplayName: model.displayName,
      externalModelId: model.externalModelId,
    });

    const benchmark = Benchmark.create({
      id: BenchmarkId.fromValue(this.dependencies.uuidGenerator.generate()),
      prompt,
      commonSettings: CommonSettings.default(),
      startedAt,
      createdAt: startedAt,
    });
    const result = BenchmarkResult.create({
      id: BenchmarkResultId.fromValue(this.dependencies.uuidGenerator.generate()),
      benchmarkId: benchmark.id.value,
      modelId,
      catalogSnapshot,
      priceSnapshot,
      createdAt: startedAt,
    });
    benchmark.recordAttempt(result);

    await this.dependencies.benchmarkRepository.create(benchmark);
    await this.dependencies.eventBus.publish(benchmark.pullDomainEvents());

    const dispatch: AttemptDispatchCommand = {
      benchmarkId: benchmark.id.value,
      resultId: result.id.value,
      providerId: provider.id.value,
      request: {
        baseUrl: provider.baseUrl,
        apiKeyEnv: provider.apiKeyEnv,
        model: model.externalModelId,
        sendSessionHeader: provider.sendSessionHeader,
        providerCostUnit: null,
      },
    };
    void this.dependencies.attemptRunner.execute(dispatch);

    return benchmark.toPrimitives();
  }
}
