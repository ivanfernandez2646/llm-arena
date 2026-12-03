import { describe, expect, it } from 'vitest';
import { BenchmarkStartedDomainEvent } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkStartedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import { MotherCreator } from '../../../../support/MotherCreator';

const OCCURRED_ON = '2026-12-03T10:00:00.000Z';

const UNSAFE_KEYS = [
  'apiKey',
  'apiKeyEnv',
  'baseUrl',
  'authorization',
  'credential',
  'responseBody',
  'rawBody',
  'headers',
];

function completedPayload(): Record<string, unknown> {
  return {
    resultId: MotherCreator.uuid(),
    benchmarkId: MotherCreator.uuid(),
    benchmarkStartedAt: OCCURRED_ON,
    modelId: MotherCreator.uuid(),
    providerId: MotherCreator.uuid(),
    providerNameSnapshot: 'OpenRouter',
    modelDisplayNameSnapshot: 'GPT mini',
    status: 'succeeded',
    errorCategory: null,
    ttftMs: 120,
    totalMs: 2000,
    generationTps: '50',
    inputTokens: 10,
    outputTokens: 20,
    estimatedCost: { amount: '0.000123', state: 'calculated', reason: null },
    revision: 3,
  };
}

describe('BenchmarkStartedDomainEvent', () => {
  it('carries benchmark id, prompt, model ids and start instant', () => {
    const payload = {
      benchmarkId: MotherCreator.uuid(),
      prompt: 'Hello there',
      modelIds: [MotherCreator.uuid()],
      startedAt: OCCURRED_ON,
    };
    const event = BenchmarkStartedDomainEvent.create(payload, OCCURRED_ON);

    expect(event.eventName).toBe(BenchmarkStartedDomainEvent.EVENT_NAME);
    expect(event.aggregateId).toBe(payload.benchmarkId);
    expect(event.occurredOn).toBe(OCCURRED_ON);
    expect(event.payload).toEqual(payload);
  });
});

describe('BenchmarkResultCompletedDomainEvent', () => {
  it('carries the full terminal projection with cost state', () => {
    const payload = completedPayload();
    const event = BenchmarkResultCompletedDomainEvent.create(payload as never, OCCURRED_ON);

    expect(event.eventName).toBe(BenchmarkResultCompletedDomainEvent.EVENT_NAME);
    expect(event.aggregateId).toBe(payload.benchmarkId);
    expect(event.payload).toEqual(payload);
  });

  it('never carries credentials, base URLs or raw provider bodies', () => {
    const event = BenchmarkResultCompletedDomainEvent.create(completedPayload() as never, OCCURRED_ON);
    const keys = Object.keys(event.payload);
    for (const unsafe of UNSAFE_KEYS) {
      expect(keys).not.toContain(unsafe);
    }
    expect(JSON.stringify(event)).not.toMatch(/Bearer |sk-/i);
  });
});
