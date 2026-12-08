import { describe, expect, it } from 'vitest';
import { BenchmarkProgressLogger } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/logging/BenchmarkProgressLogger';
import { BenchmarkStartedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkStartedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultCompletedDomainEvent';
import type { DomainEvent } from '../../../../../../src/contexts/arena/shared/domain/eventBus/DomainEvent';

class RecordingSink {
  readonly lines: string[] = [];

  log(line: string): void {
    this.lines.push(line);
  }
}

describe('BenchmarkProgressLogger', () => {
  it('subscribes to the started and completed events', () => {
    const logger = new BenchmarkProgressLogger(new RecordingSink());
    expect(logger.subscribedTo()).toEqual([
      'benchmarking.benchmark.started',
      'benchmarking.benchmark-result.completed',
    ]);
  });

  it('writes safe structured progress lines without credentials, base URLs or response text', () => {
    const sink = new RecordingSink();
    const logger = new BenchmarkProgressLogger(sink);

    const started: DomainEvent = BenchmarkStartedDomainEvent.create(
      {
        benchmarkId: 'b-1',
        prompt: 'secret prompt content',
        modelIds: ['m-1'],
        startedAt: '2026-12-03T10:00:00.000Z',
      },
      '2026-12-03T10:00:00.000Z',
    );
    logger.on(started);

    const completed: DomainEvent = BenchmarkResultCompletedDomainEvent.create(
      {
        resultId: 'r-1',
        benchmarkId: 'b-1',
        benchmarkStartedAt: '2026-12-03T10:00:00.000Z',
        modelId: 'm-1',
        providerId: 'p-1',
        providerNameSnapshot: 'OpenRouter',
        modelDisplayNameSnapshot: 'Claude Sonnet',
        status: 'succeeded',
        responseText: 'Hello world',
        errorCategory: null,
        errorMessage: null,
        providerHttpStatus: null,
        providerRequestId: null,
        ttftMs: 250,
        totalMs: 1200,
        generationTps: '55.5',
        inputTokens: 4,
        outputTokens: 50,
        usageSource: 'provider_reported',
        estimatedCost: { amount: '0.01', state: 'calculated', reason: null },
        revision: 3,
      },
      '2026-12-03T10:00:05.000Z',
    );
    logger.on(completed);

    expect(sink.lines).toHaveLength(2);
    const startedLine = JSON.parse(sink.lines[0] ?? '{}') as Record<string, unknown>;
    const completedLine = JSON.parse(sink.lines[1] ?? '{}') as Record<string, unknown>;
    expect(startedLine).toMatchObject({ level: 'info', message: 'benchmark started', benchmarkId: 'b-1' });
    expect(completedLine).toMatchObject({
      level: 'info',
      message: 'benchmark result completed',
      status: 'succeeded',
      ttftMs: 250,
      costState: 'calculated',
    });
    const allOutput = sink.lines.join('\n');
    expect(allOutput).not.toContain('secret prompt content');
    expect(allOutput).not.toContain('baseUrl');
    expect(allOutput).not.toContain('apiKey');
    expect(allOutput).not.toContain('responseText');
  });
});
