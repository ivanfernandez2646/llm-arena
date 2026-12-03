import { describe, expect, it, vi } from 'vitest';
import { BenchmarkStarter } from '../../../../../src/contexts/arena/benchmarking/application/start/BenchmarkStarter';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { PriceVersionRepositoryMock } from '../../../../../src/contexts/arena/pricing/application/find/__mocks__/PriceVersionRepositoryMock';
import { BenchmarkRepositoryMock } from '../../../../../src/contexts/arena/benchmarking/application/__mocks__/BenchmarkRepositoryMock';
import { UuidGeneratorMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/UuidGeneratorMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ModelFinder } from '../../../../../src/contexts/arena/catalog/application/find/ModelFinder';
import { ProviderFinder } from '../../../../../src/contexts/arena/catalog/application/find/ProviderFinder';
import { ApplicablePriceFinder } from '../../../../../src/contexts/arena/pricing/application/find/ApplicablePriceFinder';
import { ModelNotFound } from '../../../../../src/contexts/arena/catalog/domain/ModelNotFound';
import { InactiveModel } from '../../../../../src/contexts/arena/catalog/domain/InactiveModel';
import { InactiveProvider } from '../../../../../src/contexts/arena/catalog/domain/InactiveProvider';
import { InvalidModelSelection } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidModelSelection';
import { InvalidPrompt } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidPrompt';
import { PROMPT_MAX_CHARS } from '../../../../../src/contexts/arena/benchmarking/domain/Prompt';
import type { EventBus } from '../../../../../src/contexts/arena/shared/domain/eventBus/EventBus';
import type { DomainEvent } from '../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';
import type { AttemptRunner, AttemptDispatchCommand } from '../../../../../src/contexts/arena/benchmarking/application/run/AttemptRunner';
import type { BenchmarkPrimitives } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';
import { ModelMother } from '../../catalog/domain/Model.mother';
import { ProviderMother } from '../../catalog/domain/Provider.mother';
import { PriceVersionMother } from '../../pricing/domain/PriceVersion.mother';

const ISO_NOW = '2026-12-03T10:00:00.000Z';

class RecordingEventBus implements EventBus {
  readonly published: DomainEvent[] = [];

  async publish(events: DomainEvent[]): Promise<void> {
    this.published.push(...events);
  }
}

interface Fixture {
  starter: BenchmarkStarter;
  model: ReturnType<typeof ModelMother.create>;
  provider: ReturnType<typeof ProviderMother.create>;
  priceVersion: ReturnType<typeof PriceVersionMother.create> | null;
  modelRepository: ModelRepositoryMock;
  providerRepository: ProviderRepositoryMock;
  priceRepository: PriceVersionRepositoryMock;
  benchmarkRepository: BenchmarkRepositoryMock;
  eventBus: RecordingEventBus;
  attemptRunner: { execute: ReturnType<typeof vi.fn> };
}

function createFixture(options: { priceVersion?: ReturnType<typeof PriceVersionMother.create> | null } = {}): Fixture {
  const modelRepository = new ModelRepositoryMock();
  const providerRepository = new ProviderRepositoryMock();
  const priceRepository = new PriceVersionRepositoryMock();
  const benchmarkRepository = new BenchmarkRepositoryMock();
  const eventBus = new RecordingEventBus();
  const attemptRunner = {
    execute: vi.fn<(command: AttemptDispatchCommand) => Promise<void>>().mockResolvedValue(undefined),
  };

  const provider = ProviderMother.create();
  const model = ModelMother.create({ providerId: provider.id.value });
  modelRepository.willFind(model.id.value, model);
  providerRepository.willFind(provider.id.value, provider);
  const priceVersion =
    options.priceVersion === undefined
      ? PriceVersionMother.create({ modelId: model.id.value, effectiveFrom: '2026-01-01T00:00:00.000Z' })
      : options.priceVersion;
  priceRepository.willFindApplicable(model.id.value, priceVersion);

  const starter = new BenchmarkStarter({
    modelFinder: new ModelFinder(modelRepository),
    providerFinder: new ProviderFinder(providerRepository),
    applicablePriceFinder: new ApplicablePriceFinder(priceRepository),
    benchmarkRepository,
    uuidGenerator: new UuidGeneratorMock(),
    clock: new ClockMock(ISO_NOW),
    eventBus,
    attemptRunner: attemptRunner as unknown as AttemptRunner,
  });
  return {
    starter,
    model,
    provider,
    priceVersion,
    modelRepository,
    providerRepository,
    priceRepository,
    benchmarkRepository,
    eventBus,
    attemptRunner,
  };
}

function commandFor(fixture: Fixture): { prompt: string; modelIds: string[] } {
  return { prompt: 'Explain streaming', modelIds: [fixture.model.id.value] };
}

function firstResult(primitives: BenchmarkPrimitives) {
  const result = primitives.results[0];
  if (result === undefined) {
    throw new Error('the fixture benchmark must carry exactly one result');
  }
  return result;
}

describe('BenchmarkStarter', () => {
  it('creates the aggregate with one pending result, persists it and publishes the started event', async () => {
    const fixture = createFixture();
    const primitives = await fixture.starter.execute(commandFor(fixture));

    expect(fixture.benchmarkRepository.created).toHaveLength(1);
    expect(primitives.results).toHaveLength(1);
    expect(primitives.status).toBe('running');
    expect(firstResult(primitives).status).toBe('pending');
    expect(primitives.startedAt).toBe(ISO_NOW);
    expect(primitives.commonSettings.requestTimeoutMs).toBe(120000);
    expect(fixture.eventBus.published).toHaveLength(1);
    expect(fixture.eventBus.published[0]?.eventName).toBe('benchmarking.benchmark.started');
    expect(fixture.eventBus.published[0]?.payload).toMatchObject({
      benchmarkId: primitives.id,
      modelIds: [fixture.model.id.value],
      startedAt: ISO_NOW,
    });
  });

  it('dispatches the attempt after committing, passing the live provider request data', async () => {
    const fixture = createFixture();
    const primitives = await fixture.starter.execute(commandFor(fixture));

    expect(fixture.attemptRunner.execute).toHaveBeenCalledTimes(1);
    const dispatch = fixture.attemptRunner.execute.mock.calls[0]?.[0] as AttemptDispatchCommand;
    expect(dispatch.benchmarkId).toBe(primitives.id);
    expect(dispatch.resultId).toBe(firstResult(primitives).id);
    expect(dispatch.providerId).toBe(fixture.provider.id.value);
    expect(dispatch.request.model).toBe(fixture.model.externalModelId);
    expect(dispatch.request.baseUrl).toBe(fixture.provider.baseUrl);
    expect(dispatch.request.apiKeyEnv).toBe(fixture.provider.apiKeyEnv);
    expect(JSON.stringify(dispatch)).not.toContain('secret');
  });

  it('resolves the applicable price at startedAt and snapshots it on the result', async () => {
    const fixture = createFixture();
    const spy = vi.spyOn(fixture.priceRepository, 'findApplicable');
    const primitives = await fixture.starter.execute(commandFor(fixture));

    expect(spy).toHaveBeenCalledWith(fixture.model.id.value, ISO_NOW);
    const result = firstResult(primitives);
    expect(result.priceIdSnapshot).toBe(fixture.priceVersion?.id.value ?? null);
    expect(result.inputRateSnapshot).not.toBeNull();
    expect(result.outputRateSnapshot).not.toBeNull();
  });

  it('snapshots no price when none is applicable and still starts the benchmark', async () => {
    const fixture = createFixture({ priceVersion: null });
    const primitives = await fixture.starter.execute(commandFor(fixture));
    const result = firstResult(primitives);
    expect(result.priceIdSnapshot).toBeNull();
    expect(result.inputRateSnapshot).toBeNull();
    expect(result.outputRateSnapshot).toBeNull();
  });

  it('rejects an unknown model without creating anything', async () => {
    const fixture = createFixture();
    fixture.modelRepository.willFind(fixture.model.id.value, null);
    await expect(fixture.starter.execute(commandFor(fixture))).rejects.toBeInstanceOf(ModelNotFound);
    expect(fixture.benchmarkRepository.created).toHaveLength(0);
    expect(fixture.attemptRunner.execute).not.toHaveBeenCalled();
    expect(fixture.eventBus.published).toHaveLength(0);
  });

  it('rejects an inactive model and an inactive provider', async () => {
    const inactiveModelFixture = createFixture();
    inactiveModelFixture.modelRepository.willFind(inactiveModelFixture.model.id.value, ModelMother.create({ active: false }));
    await expect(inactiveModelFixture.starter.execute(commandFor(inactiveModelFixture))).rejects.toBeInstanceOf(InactiveModel);

    const inactiveProviderFixture = createFixture();
    inactiveProviderFixture.providerRepository.willFind(
      inactiveProviderFixture.provider.id.value,
      ProviderMother.create({ active: false }),
    );
    await expect(inactiveProviderFixture.starter.execute(commandFor(inactiveProviderFixture))).rejects.toBeInstanceOf(
      InactiveProvider,
    );
    expect(inactiveProviderFixture.benchmarkRepository.created).toHaveLength(0);
  });

  it('rejects duplicate, empty and multi-model selections', async () => {
    const fixture = createFixture();
    const modelId = fixture.model.id.value;
    const otherId = '00000000-0000-4000-8000-000000000001';
    await expect(fixture.starter.execute({ prompt: 'p', modelIds: [modelId, modelId] })).rejects.toBeInstanceOf(
      InvalidModelSelection,
    );
    await expect(fixture.starter.execute({ prompt: 'p', modelIds: [] })).rejects.toBeInstanceOf(InvalidModelSelection);
    await expect(fixture.starter.execute({ prompt: 'p', modelIds: [modelId, otherId] })).rejects.toBeInstanceOf(
      InvalidModelSelection,
    );
    expect(fixture.benchmarkRepository.created).toHaveLength(0);
  });

  it('rejects an empty and an overlong prompt before any lookup', async () => {
    const fixture = createFixture();
    await expect(fixture.starter.execute({ prompt: '   ', modelIds: [fixture.model.id.value] })).rejects.toBeInstanceOf(
      InvalidPrompt,
    );
    await expect(
      fixture.starter.execute({ prompt: 'x'.repeat(PROMPT_MAX_CHARS + 1), modelIds: [fixture.model.id.value] }),
    ).rejects.toBeInstanceOf(InvalidPrompt);
    expect(fixture.benchmarkRepository.created).toHaveLength(0);
  });

  it('preserves the original non-whitespace prompt content', async () => {
    const fixture = createFixture();
    const primitives = await fixture.starter.execute({
      prompt: '  Explain  streaming  ',
      modelIds: [fixture.model.id.value],
    });
    expect(primitives.prompt).toBe('  Explain  streaming  ');
  });

  it('keeps the accepted benchmark even when dispatching later fails', async () => {
    const fixture = createFixture();
    fixture.attemptRunner.execute.mockRejectedValue(new Error('dispatch blew up'));
    const primitives = await fixture.starter.execute(commandFor(fixture));
    expect(primitives.id).toBeTruthy();
    expect(fixture.benchmarkRepository.created).toHaveLength(1);
  });
});
