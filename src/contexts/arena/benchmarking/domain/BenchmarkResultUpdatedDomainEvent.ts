import { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';
import type { CostState, CostUnavailableReason } from '../../shared/domain/CostValue';
import type { ErrorCategoryValue } from './ErrorCategory';
import type { ResultStatusValue } from './ResultStatus';

export interface BenchmarkResultUpdatedDomainEventPayload {
  benchmarkId: string;
  resultId: string;
  status: ResultStatusValue;
  responseText: string | null;
  error: {
    category: ErrorCategoryValue | null;
    message: string | null;
    httpStatus: number | null;
    requestId: string | null;
  } | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  usageSource: 'provider_reported' | 'none';
  estimatedCost: {
    amount: string | null;
    state: CostState;
    reason: CostUnavailableReason | null;
  };
  revision: number;
  benchmarkRevision: number;
}

export class BenchmarkResultUpdatedDomainEvent extends DomainEvent {
  static readonly EVENT_NAME = 'benchmarking.benchmark-result.updated';

  private constructor(
    readonly payload: BenchmarkResultUpdatedDomainEventPayload,
    occurredOn: string,
  ) {
    super(
      BenchmarkResultUpdatedDomainEvent.EVENT_NAME,
      payload.benchmarkId,
      occurredOn,
      { ...payload },
    );
  }

  static create(
    payload: BenchmarkResultUpdatedDomainEventPayload,
    occurredOn: string,
  ): BenchmarkResultUpdatedDomainEvent {
    return new BenchmarkResultUpdatedDomainEvent(payload, occurredOn);
  }
}
