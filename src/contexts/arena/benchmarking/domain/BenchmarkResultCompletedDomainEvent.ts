import { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';
import type { CostState, CostUnavailableReason } from '../../shared/domain/CostValue';

export interface BenchmarkResultCompletedDomainEventPayload {
  resultId: string;
  benchmarkId: string;
  benchmarkStartedAt: string;
  modelId: string | null;
  providerId: string | null;
  providerNameSnapshot: string;
  modelDisplayNameSnapshot: string;
  status: string;
  errorCategory: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCost: {
    amount: string | null;
    state: CostState;
    reason: CostUnavailableReason | null;
  };
  revision: number;
}

export class BenchmarkResultCompletedDomainEvent extends DomainEvent {
  static readonly EVENT_NAME = 'benchmarking.benchmark-result.completed';

  private constructor(
    readonly payload: BenchmarkResultCompletedDomainEventPayload,
    occurredOn: string,
  ) {
    super(
      BenchmarkResultCompletedDomainEvent.EVENT_NAME,
      payload.benchmarkId,
      occurredOn,
      { ...payload },
    );
  }

  static create(
    payload: BenchmarkResultCompletedDomainEventPayload,
    occurredOn: string,
  ): BenchmarkResultCompletedDomainEvent {
    return new BenchmarkResultCompletedDomainEvent(payload, occurredOn);
  }
}
