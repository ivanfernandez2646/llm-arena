import { describe, expect, it } from 'vitest';
import { BenchmarkResult } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResult';
import { BenchmarkResultId } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultId';
import { CatalogSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/CatalogSnapshot';
import { CostValue } from '../../../../../src/contexts/arena/shared/domain/CostValue';
import { ErrorCategory } from '../../../../../src/contexts/arena/benchmarking/domain/ErrorCategory';
import { GenerationThroughput } from '../../../../../src/contexts/arena/benchmarking/domain/GenerationThroughput';
import { InvalidBenchmarkTransition } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidBenchmarkTransition';
import { PriceSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/PriceSnapshot';
import { ProviderReportedCost } from '../../../../../src/contexts/arena/benchmarking/domain/ProviderReportedCost';
import { Ttft } from '../../../../../src/contexts/arena/benchmarking/domain/Ttft';
import { TokenUsage } from '../../../../../src/contexts/arena/benchmarking/domain/TokenUsage';
import { TotalTime } from '../../../../../src/contexts/arena/benchmarking/domain/TotalTime';
import { BenchmarkResultMother } from './BenchmarkResult.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

function pendingResult(): BenchmarkResult {
  return BenchmarkResult.create({
    id: BenchmarkResultId.fromValue(MotherCreator.uuid()),
    benchmarkId: MotherCreator.uuid(),
    modelId: MotherCreator.uuid(),
    catalogSnapshot: CatalogSnapshot.fromPrimitives({
      providerName: 'OpenRouter',
      providerProtocol: 'openai_chat_completions',
      modelDisplayName: 'GPT mini',
      externalModelId: 'gpt-5-mini',
    }),
    priceSnapshot: PriceSnapshot.fromPrimitives({
      priceId: MotherCreator.uuid(),
      inputRate: '0.5',
      outputRate: '1.5',
    }),
    createdAt: MotherCreator.isoInstant(),
  });
}

const STARTED_AT = '2026-12-03T10:00:00.000Z';
const UPDATED_AT = '2026-12-03T10:00:05.000Z';

function successChanges(overrides: Record<string, unknown> = {}) {
  return {
    responseText: 'Hello!',
    ttft: Ttft.fromValue(120),
    totalTime: TotalTime.fromValue(2000),
    throughput: GenerationThroughput.fromValue(50),
    usage: undefined,
    cost: CostValue.calculated('0.000123'),
    providerCost: ProviderReportedCost.fromValue('0.01', 'usd'),
    finishedAt: '2026-12-03T10:00:02.000Z',
    ...overrides,
  };
}

function failureChanges(overrides: Record<string, unknown> = {}) {
  return {
    category: ErrorCategory.authentication(),
    message: 'Invalid API key',
    providerHttpStatus: 401,
    providerRequestId: 'req-123',
    responseText: null,
    ttft: Ttft.fromValue(null),
    totalTime: TotalTime.fromValue(80),
    usage: undefined,
    cost: null,
    providerCost: null,
    finishedAt: '2026-12-03T10:00:01.000Z',
    ...overrides,
  };
}

describe('BenchmarkResult lifecycle', () => {
  it('starts pending with revision 0 and no measurements', () => {
    const result = pendingResult();
    const primitives = result.toPrimitives();

    expect(primitives.status).toBe('pending');
    expect(primitives.revision).toBe(0);
    expect(primitives.responseText).toBeNull();
    expect(primitives.ttftMs).toBeNull();
    expect(primitives.totalMs).toBeNull();
    expect(primitives.usageSource).toBe('none');
    expect(primitives.costState).toBe('unavailable');
    expect(primitives.costUnavailableReason).toBeNull();
    expect(primitives.startedAt).toBeNull();
  });

  it('moves pending → running and records the dispatch instant', () => {
    const result = pendingResult().markRunning(STARTED_AT, UPDATED_AT);
    const primitives = result.toPrimitives();

    expect(primitives.status).toBe('running');
    expect(primitives.startedAt).toBe(STARTED_AT);
    expect(primitives.revision).toBe(1);
  });

  it('moves running → streaming and records partial text through checkpoints', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markStreaming(UPDATED_AT)
      .recordPartialText('Hel', UPDATED_AT);

    const primitives = result.toPrimitives();
    expect(primitives.status).toBe('streaming');
    expect(primitives.responseText).toBe('Hel');
    expect(primitives.revision).toBe(3);
  });

  it('completes a successful stream with metrics, usage and cost', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markStreaming(UPDATED_AT)
      .recordPartialText('Hel', UPDATED_AT)
      .markSucceeded(
        {
          responseText: 'Hello!',
          ttft: Ttft.fromValue(120),
          totalTime: TotalTime.fromValue(2000),
          throughput: GenerationThroughput.fromValue(50),
          usage: TokenUsage.reported(10, 20),
          cost: CostValue.calculated('0.000123'),
          providerCost: ProviderReportedCost.fromValue('0.01', 'usd'),
          finishedAt: '2026-12-03T10:00:02.000Z',
        },
        UPDATED_AT,
      );

    const primitives = result.toPrimitives();
    expect(primitives.status).toBe('succeeded');
    expect(primitives.responseText).toBe('Hello!');
    expect(primitives.ttftMs).toBe(120);
    expect(primitives.totalMs).toBe(2000);
    expect(primitives.generationTps).toBe('50');
    expect(primitives.inputTokens).toBe(10);
    expect(primitives.outputTokens).toBe(20);
    expect(primitives.usageSource).toBe('provider_reported');
    expect(primitives.estimatedCostUsd).toBe('0.000123');
    expect(primitives.costState).toBe('calculated');
    expect(primitives.providerCost).toBe('0.01');
    expect(primitives.providerCostUnit).toBe('usd');
    expect(primitives.finishedAt).toBe('2026-12-03T10:00:02.000Z');
    expect(primitives.revision).toBe(4);
  });

  it('succeeds with no text at all: TTFT stays null and cost may be unavailable', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markSucceeded(
        {
          responseText: null,
          ttft: Ttft.fromValue(null),
          totalTime: TotalTime.fromValue(300),
          throughput: null,
          usage: TokenUsage.reported(5, 0),
          cost: CostValue.calculated('0'),
          providerCost: null,
          finishedAt: '2026-12-03T10:00:01.000Z',
        },
        UPDATED_AT,
      );

    const primitives = result.toPrimitives();
    expect(primitives.status).toBe('succeeded');
    expect(primitives.ttftMs).toBeNull();
    expect(primitives.generationTps).toBeNull();
    expect(primitives.estimatedCostUsd).toBe('0');
    expect(primitives.outputTokens).toBe(0);
  });

  it('fails from running with partial text, valid TTFT and the safe error details', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .recordPartialText('Partial an', UPDATED_AT)
      .markFailed(
        {
          category: ErrorCategory.timeout(),
          message: 'Request aborted after 120000ms',
          providerHttpStatus: null,
          providerRequestId: null,
          responseText: 'Partial an',
          ttft: Ttft.fromValue(200),
          totalTime: TotalTime.fromValue(120000),
          usage: undefined,
          cost: null,
          providerCost: null,
          finishedAt: '2026-12-03T10:02:00.000Z',
        },
        UPDATED_AT,
      );

    const primitives = result.toPrimitives();
    expect(primitives.status).toBe('failed');
    expect(primitives.errorCategory).toBe('timeout');
    expect(primitives.responseText).toBe('Partial an');
    expect(primitives.ttftMs).toBe(200);
    expect(primitives.totalMs).toBe(120000);
    expect(primitives.revision).toBe(3);
  });

  it('times out from streaming keeping the partial text', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markStreaming(UPDATED_AT)
      .recordPartialText('Part', UPDATED_AT)
      .markTimedOut(
        {
          responseText: 'Part',
          ttft: Ttft.fromValue(200),
          totalTime: TotalTime.fromValue(120000),
          usage: undefined,
          cost: null,
          providerCost: null,
          finishedAt: '2026-12-03T10:02:00.000Z',
        },
        UPDATED_AT,
      );

    const primitives = result.toPrimitives();
    expect(primitives.status).toBe('timed_out');
    expect(primitives.errorCategory).toBe('timeout');
    expect(primitives.responseText).toBe('Part');
  });

  it('rejects every forbidden transition', () => {
    const transitions: Array<{ apply: (result: BenchmarkResult) => BenchmarkResult; from: string }> = [
      { from: 'pending', apply: (r) => r.markStreaming(UPDATED_AT) },
      { from: 'pending', apply: (r) => r.markSucceeded(successChanges(), UPDATED_AT) },
      { from: 'pending', apply: (r) => r.markFailed(failureChanges(), UPDATED_AT) },
      { from: 'pending', apply: (r) => r.markTimedOut({ ...failureChanges(), responseText: null }, UPDATED_AT) },
    ];
    for (const transition of transitions) {
      expect(() => transition.apply(pendingResult())).toThrow(InvalidBenchmarkTransition);
    }

    const streaming = pendingResult().markRunning(STARTED_AT, UPDATED_AT).markStreaming(UPDATED_AT);
    expect(() => streaming.markRunning(STARTED_AT, UPDATED_AT)).toThrow(InvalidBenchmarkTransition);

    for (const terminal of [
      pendingResult()
        .markRunning(STARTED_AT, UPDATED_AT)
        .markSucceeded(successChanges(), UPDATED_AT),
      pendingResult().markRunning(STARTED_AT, UPDATED_AT).markFailed(failureChanges(), UPDATED_AT),
      pendingResult().markRunning(STARTED_AT, UPDATED_AT).markTimedOut(
        {
          responseText: null,
          ttft: Ttft.fromValue(null),
          totalTime: TotalTime.fromValue(120000),
          usage: undefined,
          cost: null,
          providerCost: null,
          finishedAt: '2026-12-03T10:02:00.000Z',
        },
        UPDATED_AT,
      ),
    ]) {
      expect(() => terminal.markRunning(STARTED_AT, UPDATED_AT)).toThrow(InvalidBenchmarkTransition);
      expect(() => terminal.markStreaming(UPDATED_AT)).toThrow(InvalidBenchmarkTransition);
      expect(() => terminal.recordPartialText('more', UPDATED_AT)).toThrow(InvalidBenchmarkTransition);
      expect(() => terminal.markSucceeded(successChanges(), UPDATED_AT)).toThrow(InvalidBenchmarkTransition);
      expect(() => terminal.markFailed(failureChanges(), UPDATED_AT)).toThrow(InvalidBenchmarkTransition);
      expect(() => terminal.markTimedOut({ ...failureChanges(), responseText: null }, UPDATED_AT)).toThrow(
        InvalidBenchmarkTransition,
      );
      expect(terminal.toPrimitives().revision).toBeLessThanOrEqual(3);
    }
  });

  it('round-trips through primitives preserving every field including the revision', () => {
    const original = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markStreaming(UPDATED_AT)
      .markSucceeded(
        {
          responseText: 'Hello!',
          ttft: Ttft.fromValue(120),
          totalTime: TotalTime.fromValue(2000),
          throughput: GenerationThroughput.fromValue(50),
          usage: TokenUsage.reported(10, 20),
          cost: CostValue.calculated('0.000123'),
          providerCost: ProviderReportedCost.fromValue('0.0123', 'credits'),
          finishedAt: '2026-12-03T10:00:02.000Z',
        },
        UPDATED_AT,
      );

    const rehydrated = BenchmarkResult.fromPrimitives(original.toPrimitives());

    expect(rehydrated.toPrimitives()).toEqual(original.toPrimitives());
  });

  it('surfaces corrupt stored rows as domain errors, never silently coerced values', () => {
    const base = BenchmarkResultMother.random();
    const corruptStatus = { ...base, status: 'delivered' as never };
    expect(() => BenchmarkResult.fromPrimitives(corruptStatus)).toThrow();

    const corruptCategory = {
      ...base,
      status: 'failed' as never,
      errorCategory: 'exploded' as never,
    };
    expect(() => BenchmarkResult.fromPrimitives(corruptCategory)).toThrow();

    const corruptCost = { ...base, costState: 'calculated' as never, estimatedCostUsd: null };
    expect(() => BenchmarkResult.fromPrimitives(corruptCost)).toThrow();

    const corruptCostAmount = {
      ...base,
      costState: 'unavailable' as never,
      estimatedCostUsd: '0.5',
    };
    expect(() => BenchmarkResult.fromPrimitives(corruptCostAmount)).toThrow();

    const orphanUnit = { ...base, providerCost: null, providerCostUnit: 'usd' as never };
    expect(() => BenchmarkResult.fromPrimitives(orphanUnit)).toThrow();
  });

  it('keeps usage already stored when a terminal update does not carry usage', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markStreaming(UPDATED_AT)
      .markSucceeded(
        {
          responseText: 'Hello!',
          ttft: Ttft.fromValue(120),
          totalTime: TotalTime.fromValue(2000),
          throughput: GenerationThroughput.fromValue(50),
          usage: TokenUsage.reported(10, 20),
          cost: CostValue.calculated('0.000123'),
          providerCost: null,
          finishedAt: '2026-12-03T10:00:02.000Z',
        },
        UPDATED_AT,
      );

    expect(result.toPrimitives().usageSource).toBe('provider_reported');
    expect(result.toPrimitives().inputTokens).toBe(10);
  });
});

describe('BenchmarkResult interruption', () => {
  it('marks a running attempt interrupted and preserves its measurements and partial data', () => {
    const result = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .recordPartialText('Hel', UPDATED_AT)
      .markInterrupted('2026-12-03T10:01:00.000Z', '2026-12-03T10:01:00.000Z');
    const primitives = result.toPrimitives();

    expect(primitives.status).toBe('interrupted');
    expect(primitives.errorCategory).toBe('interrupted');
    expect(primitives.errorMessage).toBeTruthy();
    expect(primitives.responseText).toBe('Hel');
    expect(primitives.startedAt).toBe(STARTED_AT);
    expect(primitives.finishedAt).toBe('2026-12-03T10:01:00.000Z');
    expect(primitives.revision).toBe(3);
  });

  it('marks a pending attempt that never started as interrupted', () => {
    const result = pendingResult().markInterrupted('2026-12-03T10:01:00.000Z', '2026-12-03T10:01:00.000Z');

    expect(result.toPrimitives().status).toBe('interrupted');
    expect(result.toPrimitives().startedAt).toBeNull();
  });

  it('survives the primitives round-trip as interrupted', () => {
    const original = pendingResult()
      .markRunning(STARTED_AT, UPDATED_AT)
      .markInterrupted('2026-12-03T10:01:00.000Z', UPDATED_AT);

    const rehydrated = BenchmarkResult.fromPrimitives(original.toPrimitives());
    expect(rehydrated.toPrimitives()).toEqual(original.toPrimitives());
  });

  it('never lets a terminal result become interrupted', () => {
    const terminals = [
      pendingResult()
        .markRunning(STARTED_AT, UPDATED_AT)
        .markStreaming(UPDATED_AT)
        .markSucceeded(
          {
            responseText: 'Hello!',
            ttft: Ttft.fromValue(120),
            totalTime: TotalTime.fromValue(2000),
            throughput: GenerationThroughput.fromValue(50),
            usage: undefined,
            cost: CostValue.calculated('0.000123'),
            providerCost: null,
            finishedAt: '2026-12-03T10:00:02.000Z',
          },
          UPDATED_AT,
        ),
      pendingResult().markRunning(STARTED_AT, UPDATED_AT).markFailed(failureChanges(), UPDATED_AT),
      pendingResult().markRunning(STARTED_AT, UPDATED_AT).markTimedOut(
        {
          responseText: null,
          ttft: Ttft.fromValue(null),
          totalTime: TotalTime.fromValue(120000),
          usage: undefined,
          cost: null,
          providerCost: null,
          finishedAt: '2026-12-03T10:02:00.000Z',
        },
        UPDATED_AT,
      ),
      pendingResult().markInterrupted('2026-12-03T10:01:00.000Z', UPDATED_AT),
    ];

    for (const terminal of terminals) {
      const revisionBefore = terminal.toPrimitives().revision;
      expect(() => terminal.markInterrupted('2026-12-03T10:03:00.000Z', UPDATED_AT)).toThrow(
        InvalidBenchmarkTransition,
      );
      expect(terminal.toPrimitives().revision).toBe(revisionBefore);
    }
  });
});
