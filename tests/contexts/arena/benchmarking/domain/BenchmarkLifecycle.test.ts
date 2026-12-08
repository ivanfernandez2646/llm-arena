import { describe, expect, it } from 'vitest';
import { Benchmark } from '../../../../../src/contexts/arena/benchmarking/domain/Benchmark';
import { BenchmarkId } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkId';
import { BenchmarkResult } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResult';
import { BenchmarkResultId } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultId';
import { BenchmarkStartedDomainEvent } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkStartedDomainEvent';
import { DuplicateModelResult } from '../../../../../src/contexts/arena/benchmarking/domain/DuplicateModelResult';
import { InvalidBenchmarkOutcome } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidBenchmarkOutcome';
import { InvalidBenchmarkTransition } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidBenchmarkTransition';
import { CatalogSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/CatalogSnapshot';
import { CommonSettings } from '../../../../../src/contexts/arena/benchmarking/domain/CommonSettings';
import { CostValue } from '../../../../../src/contexts/arena/shared/domain/CostValue';
import { ErrorCategory } from '../../../../../src/contexts/arena/benchmarking/domain/ErrorCategory';
import { PriceSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/PriceSnapshot';
import { Prompt } from '../../../../../src/contexts/arena/benchmarking/domain/Prompt';
import { Ttft } from '../../../../../src/contexts/arena/benchmarking/domain/Ttft';
import { TotalTime } from '../../../../../src/contexts/arena/benchmarking/domain/TotalTime';
import { BenchmarkMother } from './Benchmark.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

const STARTED_AT = '2026-12-03T10:00:00.000Z';

function freshBenchmark(): Benchmark {
  return Benchmark.create({
    id: BenchmarkId.fromValue(MotherCreator.uuid()),
    prompt: Prompt.fromValue('What is the capital of France?'),
    commonSettings: CommonSettings.default(),
    startedAt: STARTED_AT,
    createdAt: STARTED_AT,
  });
}

function attemptFor(benchmark: Benchmark, modelId: string): BenchmarkResult {
  return BenchmarkResult.create({
    id: BenchmarkResultId.fromValue(MotherCreator.uuid()),
    benchmarkId: benchmark.toPrimitives().id,
    modelId,
    catalogSnapshot: CatalogSnapshot.fromPrimitives({
      providerName: 'OpenRouter',
      providerProtocol: 'openai_chat_completions',
      modelDisplayName: 'GPT mini',
      externalModelId: 'gpt-5-mini',
    }),
    priceSnapshot: PriceSnapshot.none(),
    createdAt: STARTED_AT,
  });
}

describe('Benchmark.create and recordAttempt', () => {
  it('starts running with no finished instant and revision 0', () => {
    const benchmark = freshBenchmark();
    const primitives = benchmark.toPrimitives();

    expect(primitives.status).toBe('running');
    expect(primitives.startedAt).toBe(STARTED_AT);
    expect(primitives.finishedAt).toBeNull();
    expect(primitives.revision).toBe(0);
    expect(primitives.results).toEqual([]);
  });

  it('records exactly one started event with the prompt and model IDs, published once', () => {
    const benchmark = freshBenchmark();
    const modelId = MotherCreator.uuid();
    benchmark.recordAttempt(attemptFor(benchmark, modelId));

    const events = benchmark.pullDomainEvents();
    expect(events).toHaveLength(1);
    const started = events[0];
    expect(started).toBeInstanceOf(BenchmarkStartedDomainEvent);
    expect(started?.eventName).toBe(BenchmarkStartedDomainEvent.EVENT_NAME);
    expect(started?.aggregateId).toBe(benchmark.toPrimitives().id);
    const payload = started?.payload as { prompt: string; modelIds: string[]; startedAt: string };
    expect(payload.prompt).toBe('What is the capital of France?');
    expect(payload.modelIds).toEqual([modelId]);
    expect(payload.startedAt).toBe(STARTED_AT);

    expect(benchmark.pullDomainEvents()).toEqual([]);
  });

  it('rejects a second attempt for the same model', () => {
    const benchmark = freshBenchmark();
    const modelId = MotherCreator.uuid();
    benchmark.recordAttempt(attemptFor(benchmark, modelId));

    expect(() => benchmark.recordAttempt(attemptFor(benchmark, modelId))).toThrow(DuplicateModelResult);
  });
});

function succeededResult(benchmark: Benchmark, modelId: string): BenchmarkResult {
  const result = attemptFor(benchmark, modelId);
  return result.markRunning(STARTED_AT, STARTED_AT).markSucceeded(
    {
      responseText: 'ok',
      ttft: Ttft.fromValue(100),
      totalTime: TotalTime.fromValue(1000),
      throughput: null,
      usage: undefined,
      cost: CostValue.calculated('0.000123'),
      providerCost: null,
      finishedAt: STARTED_AT,
    },
    STARTED_AT,
  );
}

function failedResult(benchmark: Benchmark, modelId: string): BenchmarkResult {
  const result = attemptFor(benchmark, modelId);
  return result.markRunning(STARTED_AT, STARTED_AT).markFailed(
    {
      category: ErrorCategory.network(),
      message: 'Connection reset',
      providerHttpStatus: null,
      providerRequestId: null,
      responseText: null,
      ttft: Ttft.fromValue(null),
      totalTime: TotalTime.fromValue(10),
      usage: undefined,
      cost: null,
      providerCost: null,
      finishedAt: STARTED_AT,
    },
    STARTED_AT,
  );
}

describe('Benchmark aggregate finalization', () => {
  it('is succeeded when every result succeeded', () => {
    const benchmark = freshBenchmark();
    const first = succeededResult(benchmark, MotherCreator.uuid());
    const second = succeededResult(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(first);
    benchmark.recordAttempt(second);
    benchmark.replaceResult(first);
    benchmark.replaceResult(second);

    const finished = benchmark.finalize(STARTED_AT);

    expect(finished.statusValue).toBe('succeeded');
    expect(finished.toPrimitives().finishedAt).toBe(STARTED_AT);
    expect(finished.toPrimitives().revision).toBe(1);
  });

  it('is failed when the single result failed', () => {
    const benchmark = freshBenchmark();
    const result = failedResult(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(result);
    benchmark.replaceResult(result);

    expect(benchmark.finalize(STARTED_AT).statusValue).toBe('failed');
  });

  it('is failed when the single result timed out', () => {
    const benchmark = freshBenchmark();
    const result = attemptFor(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(result);
    benchmark.replaceResult(
      result.markRunning(STARTED_AT, STARTED_AT).markTimedOut(
        {
          responseText: null,
          ttft: Ttft.fromValue(null),
          totalTime: TotalTime.fromValue(120000),
          usage: undefined,
          cost: null,
          providerCost: null,
          finishedAt: STARTED_AT,
        },
        STARTED_AT,
      ),
    );

    expect(benchmark.finalize(STARTED_AT).statusValue).toBe('failed');
  });

  it('is partial_failure when some models succeeded and others failed', () => {
    const benchmark = freshBenchmark();
    const succeeded = succeededResult(benchmark, MotherCreator.uuid());
    const failed = failedResult(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(succeeded);
    benchmark.recordAttempt(failed);
    benchmark.replaceResult(succeeded);
    benchmark.replaceResult(failed);

    expect(benchmark.finalize(STARTED_AT).statusValue).toBe('partial_failure');
  });

  it('is interrupted when every result was interrupted', () => {
    const benchmark = freshBenchmark();
    const first = attemptFor(benchmark, MotherCreator.uuid()).markRunning(STARTED_AT, STARTED_AT).markInterrupted(STARTED_AT, STARTED_AT);
    const second = attemptFor(benchmark, MotherCreator.uuid()).markInterrupted(STARTED_AT, STARTED_AT);
    benchmark.recordAttempt(first);
    benchmark.recordAttempt(second);
    benchmark.replaceResult(first);
    benchmark.replaceResult(second);

    const finished = benchmark.finalize(STARTED_AT);
    expect(finished.statusValue).toBe('interrupted');
  });

  it('is interrupted when some results were interrupted and the rest failed, with no success', () => {
    const benchmark = freshBenchmark();
    const interrupted = attemptFor(benchmark, MotherCreator.uuid()).markRunning(STARTED_AT, STARTED_AT).markInterrupted(STARTED_AT, STARTED_AT);
    const failed = failedResult(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(interrupted);
    benchmark.recordAttempt(failed);
    benchmark.replaceResult(interrupted);
    benchmark.replaceResult(failed);

    expect(benchmark.finalize(STARTED_AT).statusValue).toBe('interrupted');
  });

  it('is partial_failure when a success coexists with interrupted results', () => {
    const benchmark = freshBenchmark();
    const succeeded = succeededResult(benchmark, MotherCreator.uuid());
    const interrupted = attemptFor(benchmark, MotherCreator.uuid()).markInterrupted(STARTED_AT, STARTED_AT);
    benchmark.recordAttempt(succeeded);
    benchmark.recordAttempt(interrupted);
    benchmark.replaceResult(succeeded);
    benchmark.replaceResult(interrupted);

    expect(benchmark.finalize(STARTED_AT).statusValue).toBe('partial_failure');
  });

  it('refuses to finalize while a result is still non-terminal', () => {
    const benchmark = freshBenchmark();
    const succeeded = succeededResult(benchmark, MotherCreator.uuid());
    const pending = attemptFor(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(succeeded);
    benchmark.recordAttempt(pending);
    benchmark.replaceResult(succeeded);

    expect(() => benchmark.finalize(STARTED_AT)).toThrow(InvalidBenchmarkOutcome);
    expect(benchmark.statusValue).toBe('running');
  });

  it('refuses to finalize an already terminal aggregate a second time', () => {
    const benchmark = freshBenchmark();
    const result = succeededResult(benchmark, MotherCreator.uuid());
    benchmark.recordAttempt(result);
    benchmark.replaceResult(result);

    const finished = benchmark.finalize(STARTED_AT);
    expect(() => finished.finalize(STARTED_AT)).toThrow(InvalidBenchmarkTransition);
    expect(finished.toPrimitives().revision).toBe(1);
  });
});

describe('Benchmark fromPrimitives round-trip', () => {
  it('preserves prompt, settings, status, revisions and results', () => {
    const original = BenchmarkMother.create({ status: 'running', revision: 3 });
    const rehydrated = Benchmark.fromPrimitives(original.toPrimitives());

    expect(rehydrated.toPrimitives()).toEqual(original.toPrimitives());
    expect(rehydrated.pullDomainEvents()).toEqual([]);
  });
});
