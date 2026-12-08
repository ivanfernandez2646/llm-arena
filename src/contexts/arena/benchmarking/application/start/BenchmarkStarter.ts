import type { AttemptScheduler } from '../run/AttemptScheduler';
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
  attemptScheduler: AttemptScheduler;
}

interface ResolvedModel {
  modelId: string;
  providerId: string;
  providerRequest: {
    baseUrl: string;
    apiKeyEnv: string;
    model: string;
    sendSessionHeader: boolean;
    providerCostUnit: null;
  };
  catalogSnapshot: CatalogSnapshot;
  priceSnapshot: PriceSnapshot;
}

export class BenchmarkStarter {
  constructor(private readonly dependencies: BenchmarkStarterDependencies) {}

  async execute(command: StartBenchmarkCommand): Promise<ReturnType<Benchmark['toPrimitives']>> {
    const prompt = Prompt.fromValue(command.prompt);
    const modelIds = this.selectionFrom(command.modelIds);
    const startedAt = this.dependencies.clock.nowIso();
    const resolvedModels: ResolvedModel[] = [];
    for (const modelId of modelIds) {
      resolvedModels.push(await this.resolveModel(modelId, startedAt));
    }

    const benchmark = Benchmark.create({
      id: BenchmarkId.fromValue(this.dependencies.uuidGenerator.generate()),
      prompt,
      commonSettings: CommonSettings.default(),
      startedAt,
      createdAt: startedAt,
    });

    const dispatchCommands: {
      benchmarkId: string;
      resultId: string;
      providerId: string;
      request: ResolvedModel['providerRequest'];
    }[] = [];
    for (const resolved of resolvedModels) {
      const result = BenchmarkResult.create({
        id: BenchmarkResultId.fromValue(this.dependencies.uuidGenerator.generate()),
        benchmarkId: benchmark.id.value,
        modelId: resolved.modelId,
        catalogSnapshot: resolved.catalogSnapshot,
        priceSnapshot: resolved.priceSnapshot,
        createdAt: startedAt,
      });
      benchmark.recordAttempt(result);
      dispatchCommands.push({
        benchmarkId: benchmark.id.value,
        resultId: result.id.value,
        providerId: resolved.providerId,
        request: resolved.providerRequest,
      });
    }

    await this.dependencies.benchmarkRepository.create(benchmark);
    await this.dependencies.eventBus.publish(benchmark.pullDomainEvents());

    for (const dispatch of dispatchCommands) {
      this.dependencies.attemptScheduler.enqueue(dispatch);
    }

    return benchmark.toPrimitives();
  }

  private selectionFrom(modelIds: string[]): string[] {
    if (modelIds.length === 0) {
      throw new InvalidModelSelection('at least one model ID is required');
    }
    if (new Set(modelIds).size !== modelIds.length) {
      throw new InvalidModelSelection('model IDs must be unique');
    }
    return modelIds;
  }

  private async resolveModel(modelId: string, startedAt: string): Promise<ResolvedModel> {
    const model = await this.dependencies.modelFinder.execute(modelId);
    if (!model.active) {
      throw new InactiveModel(modelId);
    }
    const provider = await this.dependencies.providerFinder.execute(model.providerId);
    if (!provider.active) {
      throw new InactiveProvider(model.providerId);
    }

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

    return {
      modelId,
      providerId: provider.id.value,
      providerRequest: {
        baseUrl: provider.baseUrl,
        apiKeyEnv: provider.apiKeyEnv,
        model: model.externalModelId,
        sendSessionHeader: provider.sendSessionHeader,
        providerCostUnit: null,
      },
      catalogSnapshot,
      priceSnapshot,
    };
  }
}
