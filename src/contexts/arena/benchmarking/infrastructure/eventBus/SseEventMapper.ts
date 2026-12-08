import type { DomainEvent } from '../../../shared/domain/eventBus/DomainEvent';
import type { BenchmarkResource } from '../../../../../pages/api/benchmarks/benchmarkResource';
import { BenchmarkUpdatedDomainEvent } from '../../domain/BenchmarkUpdatedDomainEvent';
import { BenchmarkCompletedDomainEvent } from '../../domain/BenchmarkCompletedDomainEvent';
import { BenchmarkResultCompletedDomainEvent } from '../../domain/BenchmarkResultCompletedDomainEvent';
import { BenchmarkResultUpdatedDomainEvent } from '../../domain/BenchmarkResultUpdatedDomainEvent';
import type { BenchmarkResultUpdatedDomainEventPayload } from '../../domain/BenchmarkResultUpdatedDomainEvent';
import type { BenchmarkResultCompletedDomainEventPayload } from '../../domain/BenchmarkResultCompletedDomainEvent';

export interface SseFrame {
  event: string;
  data: string;
}

export class SseEventMapper {
  static benchmarkSnapshot(resource: BenchmarkResource): SseFrame {
    return { event: 'benchmark.snapshot', data: JSON.stringify(resource) };
  }

  static heartbeat(): SseFrame {
    return { event: 'heartbeat', data: '{}' };
  }

  static fromDomainEvent(event: DomainEvent): SseFrame | null {
    if (event instanceof BenchmarkResultUpdatedDomainEvent) {
      return { event: 'result.updated', data: JSON.stringify(SseEventMapper.resultProjection(event.payload)) };
    }
    if (event instanceof BenchmarkResultCompletedDomainEvent) {
      return { event: 'result.updated', data: JSON.stringify(SseEventMapper.completedProjection(event.payload)) };
    }
    if (event instanceof BenchmarkUpdatedDomainEvent) {
      const payload = event.payload;
      return {
        event: 'benchmark.updated',
        data: JSON.stringify({
          id: payload.benchmarkId,
          status: payload.status,
          finishedAt: payload.finishedAt,
          revision: payload.revision,
        }),
      };
    }
    if (event instanceof BenchmarkCompletedDomainEvent) {
      const payload = event.payload;
      return {
        event: 'benchmark.completed',
        data: JSON.stringify({
          id: payload.benchmarkId,
          status: payload.status,
          finishedAt: payload.finishedAt,
          revision: payload.revision,
        }),
      };
    }
    return null;
  }

  static toWire(frame: SseFrame): string {
    return `event: ${frame.event}\ndata: ${frame.data}\n\n`;
  }

  private static resultProjection(payload: BenchmarkResultUpdatedDomainEventPayload) {
    return {
      id: payload.resultId,
      benchmarkId: payload.benchmarkId,
      status: payload.status,
      responseText: payload.responseText,
      error: payload.error,
      ttftMs: payload.ttftMs,
      totalMs: payload.totalMs,
      generationTps: payload.generationTps,
      usage: {
        inputTokens: payload.inputTokens,
        outputTokens: payload.outputTokens,
        source: payload.usageSource,
      },
      estimatedCost: {
        amount: payload.estimatedCost.amount,
        state: payload.estimatedCost.state,
        reason: payload.estimatedCost.reason,
      },
      revision: payload.revision,
    };
  }

  private static completedProjection(payload: BenchmarkResultCompletedDomainEventPayload) {
    const hasError =
      payload.errorCategory !== null ||
      payload.errorMessage !== null ||
      payload.providerHttpStatus !== null ||
      payload.providerRequestId !== null;
    return {
      id: payload.resultId,
      benchmarkId: payload.benchmarkId,
      status: payload.status,
      responseText: payload.responseText,
      error: hasError
        ? {
            category: payload.errorCategory,
            message: payload.errorMessage,
            httpStatus: payload.providerHttpStatus,
            requestId: payload.providerRequestId,
          }
        : null,
      ttftMs: payload.ttftMs,
      totalMs: payload.totalMs,
      generationTps: payload.generationTps,
      usage: {
        inputTokens: payload.inputTokens,
        outputTokens: payload.outputTokens,
        source: payload.usageSource,
      },
      estimatedCost: {
        amount: payload.estimatedCost.amount,
        state: payload.estimatedCost.state,
        reason: payload.estimatedCost.reason,
      },
      revision: payload.revision,
    };
  }
}
