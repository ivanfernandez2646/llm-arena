import type { EventBus } from '../../../shared/domain/eventBus/EventBus';
import type { Clock } from '../../../shared/domain/Clock';
import type { CostEstimator } from '../../../pricing/application/calculate/CostEstimator';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import { Benchmark } from '../../domain/Benchmark';
import { BenchmarkId } from '../../domain/BenchmarkId';
import { BenchmarkUpdatedDomainEvent } from '../../domain/BenchmarkUpdatedDomainEvent';
import { BenchmarkCompletedDomainEvent } from '../../domain/BenchmarkCompletedDomainEvent';
import { BenchmarkNotFound } from '../../domain/BenchmarkNotFound';
import { BenchmarkResult } from '../../domain/BenchmarkResult';
import { BenchmarkResultCompletedDomainEvent } from '../../domain/BenchmarkResultCompletedDomainEvent';
import type { ErrorCategory } from '../../domain/ErrorCategory';
import type { GenerationThroughput } from '../../domain/GenerationThroughput';
import type { ProviderReportedCost } from '../../domain/ProviderReportedCost';
import { ResultNotInBenchmark } from '../../domain/ResultNotInBenchmark';
import { ResultStatus } from '../../domain/ResultStatus';
import { Ttft } from '../../domain/Ttft';
import { TotalTime } from '../../domain/TotalTime';
import type { TokenUsage } from '../../domain/TokenUsage';

export type TerminalResultOutcome =
  | {
      kind: 'succeeded';
      responseText: string | null;
      ttftMs: number | null;
      totalMs: number;
      throughput: GenerationThroughput | null;
      usage: TokenUsage;
      providerCost: ProviderReportedCost | null;
      finishedAt: string;
    }
  | {
      kind: 'failed';
      category: ErrorCategory;
      message: string | null;
      httpStatus: number | null;
      requestId: string | null;
      responseText: string | null;
      ttftMs: number | null;
      totalMs: number | null;
      usage: TokenUsage;
      providerCost: ProviderReportedCost | null;
      finishedAt: string;
    }
  | {
      kind: 'timedOut';
      responseText: string | null;
      ttftMs: number | null;
      totalMs: number | null;
      usage: TokenUsage;
      providerCost: ProviderReportedCost | null;
      finishedAt: string;
    };

export interface CompleteResultRequest {
  benchmarkId: string;
  resultId: string;
  providerId: string | null;
  outcome: TerminalResultOutcome;
}

export interface ResultCompleterDependencies {
  repository: BenchmarkRepository;
  costEstimator: CostEstimator;
  eventBus: EventBus;
  clock: Clock;
}

export class ResultCompleter {
  private readonly completionChains = new Map<string, Promise<unknown>>();

  constructor(private readonly dependencies: ResultCompleterDependencies) {}

  async execute(request: CompleteResultRequest): Promise<void> {
    const previous = this.completionChains.get(request.benchmarkId) ?? Promise.resolve();
    const execution = previous.then(() => this.complete(request));
    const tracked = execution.catch(() => undefined);
    this.completionChains.set(request.benchmarkId, tracked);
    try {
      await execution;
    } finally {
      if (this.completionChains.get(request.benchmarkId) === tracked) {
        this.completionChains.delete(request.benchmarkId);
      }
    }
  }

  private async complete(request: CompleteResultRequest): Promise<void> {
    const benchmark = await this.dependencies.repository.find(BenchmarkId.fromValue(request.benchmarkId));
    if (benchmark === null) {
      throw new BenchmarkNotFound(request.benchmarkId);
    }
    const stored = benchmark.results.find((candidate) => candidate.id.value === request.resultId);
    if (stored === undefined) {
      throw new ResultNotInBenchmark(request.resultId);
    }
    // Duplicate terminal completions are a no-op: the first terminal write wins
    // and no extra revision or event is produced (docs/persistence.md §4.4).
    if (ResultStatus.fromValue(stored.statusValue).isTerminal()) {
      return;
    }

    const cost = this.dependencies.costEstimator.execute({
      inputRate: stored.priceSnapshotPrimitives.inputRate,
      outputRate: stored.priceSnapshotPrimitives.outputRate,
      inputTokens: request.outcome.usage.inputTokens,
      outputTokens: request.outcome.usage.outputTokens,
      usageReported: request.outcome.usage.source === 'provider_reported',
    });

    const updatedAt = this.dependencies.clock.nowIso();
    const terminal = this.applyOutcome(stored, request.outcome, cost, updatedAt);
    benchmark.replaceResult(terminal);
    const finalized = this.finalizeBenchmark(benchmark, request.outcome.finishedAt);
    await this.dependencies.repository.saveTerminalResult(terminal, finalized.benchmark);

    const events: (BenchmarkResultCompletedDomainEvent | BenchmarkCompletedDomainEvent | BenchmarkUpdatedDomainEvent)[] = [
      this.completionEvent(terminal, finalized.benchmark, request),
    ];
    if (finalized.finalized) {
      const primitives = finalized.benchmark.toPrimitives();
      events.push(
        BenchmarkCompletedDomainEvent.create(
          {
            benchmarkId: primitives.id,
            status: primitives.status,
            finishedAt: primitives.finishedAt ?? request.outcome.finishedAt,
            revision: primitives.revision,
          },
          this.dependencies.clock.nowIso(),
        ),
      );
    } else if (finalized.benchmark.statusValue === 'running') {
      const primitives = finalized.benchmark.toPrimitives();
      events.push(
        BenchmarkUpdatedDomainEvent.create(
          {
            benchmarkId: primitives.id,
            status: primitives.status,
            finishedAt: primitives.finishedAt,
            revision: primitives.revision,
          },
          this.dependencies.clock.nowIso(),
        ),
      );
    }
    await this.dependencies.eventBus.publish(events);
  }

  private completionEvent(
    terminal: BenchmarkResult,
    benchmark: Benchmark,
    request: CompleteResultRequest,
  ): BenchmarkResultCompletedDomainEvent {
    return BenchmarkResultCompletedDomainEvent.create(
      {
        resultId: terminal.id.value,
        benchmarkId: benchmark.id.value,
        benchmarkStartedAt: benchmark.startedAt,
        modelId: terminal.modelId,
        providerId: request.providerId,
        providerNameSnapshot: terminal.toPrimitives().providerNameSnapshot,
        modelDisplayNameSnapshot: terminal.toPrimitives().modelDisplayNameSnapshot,
        status: terminal.statusValue,
        responseText: terminal.toPrimitives().responseText,
        errorCategory: terminal.toPrimitives().errorCategory,
        errorMessage: terminal.toPrimitives().errorMessage,
        providerHttpStatus: terminal.toPrimitives().providerHttpStatus,
        providerRequestId: terminal.toPrimitives().providerRequestId,
        ttftMs: terminal.toPrimitives().ttftMs,
        totalMs: terminal.toPrimitives().totalMs,
        generationTps: terminal.toPrimitives().generationTps,
        inputTokens: terminal.toPrimitives().inputTokens,
        outputTokens: terminal.toPrimitives().outputTokens,
        usageSource: terminal.toPrimitives().usageSource,
        estimatedCost: {
          amount: terminal.toPrimitives().estimatedCostUsd,
          state: terminal.toPrimitives().costState,
          reason: terminal.toPrimitives().costUnavailableReason,
        },
        revision: terminal.revision,
      },
      this.dependencies.clock.nowIso(),
    );
  }

  private applyOutcome(
    stored: BenchmarkResult,
    outcome: TerminalResultOutcome,
    cost: ReturnType<CostEstimator['execute']>,
    updatedAt: string,
  ): BenchmarkResult {
    const ttft = Ttft.fromValue(outcome.ttftMs);
    const totalTime = TotalTime.fromValue(outcome.totalMs);
    if (outcome.kind === 'succeeded') {
      return stored.markSucceeded(
        {
          responseText: outcome.responseText,
          ttft,
          totalTime,
          throughput: outcome.throughput,
          usage: outcome.usage,
          cost,
          providerCost: outcome.providerCost,
          finishedAt: outcome.finishedAt,
        },
        updatedAt,
      );
    }
    if (outcome.kind === 'timedOut') {
      return stored.markTimedOut(
        {
          responseText: outcome.responseText,
          ttft,
          totalTime,
          usage: outcome.usage,
          cost,
          providerCost: outcome.providerCost,
          finishedAt: outcome.finishedAt,
        },
        updatedAt,
      );
    }
    return stored.markFailed(
      {
        category: outcome.category,
        message: outcome.message,
        providerHttpStatus: outcome.httpStatus,
        providerRequestId: outcome.requestId,
        responseText: outcome.responseText,
        ttft,
        totalTime,
        usage: outcome.usage,
        cost,
        providerCost: outcome.providerCost,
        finishedAt: outcome.finishedAt,
      },
      updatedAt,
    );
  }

  private finalizeBenchmark(benchmark: Benchmark, finishedAt: string): { benchmark: Benchmark; finalized: boolean } {
    if (benchmark.statusValue !== 'running') {
      return { benchmark, finalized: false };
    }
    const allTerminal = benchmark.results.every((result) =>
      ResultStatus.fromValue(result.statusValue).isTerminal(),
    );
    if (!allTerminal) {
      return { benchmark, finalized: false };
    }
    return { benchmark: benchmark.finalize(finishedAt), finalized: true };
  }
}
