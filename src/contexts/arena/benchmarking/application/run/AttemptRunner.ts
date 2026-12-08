import type { Clock } from '../../../shared/domain/Clock';
import type { EventBus } from '../../../shared/domain/eventBus/EventBus';
import type { ProviderCostUnit } from '../../domain/ProviderReportedCost';
import { ProviderReportedCost } from '../../domain/ProviderReportedCost';
import type {
  ChatCompletionsGateway,
  ChatCompletionsRequest,
} from '../../domain/ChatCompletionsGateway';
import { BenchmarkId } from '../../domain/BenchmarkId';
import { BenchmarkNotFound } from '../../domain/BenchmarkNotFound';
import { BenchmarkResultUpdatedDomainEvent } from '../../domain/BenchmarkResultUpdatedDomainEvent';
import { ErrorCategory } from '../../domain/ErrorCategory';
import { GenerationThroughput } from '../../domain/GenerationThroughput';
import { MetricsCalculator } from '../../domain/MetricsCalculator';
import { ResultNotInBenchmark } from '../../domain/ResultNotInBenchmark';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import { TokenUsage } from '../../domain/TokenUsage';
import type { BenchmarkResult } from '../../domain/BenchmarkResult';
import type { Benchmark } from '../../domain/Benchmark';
import type { CompleteResultRequest, ResultCompleter } from '../complete/ResultCompleter';

export interface AttemptDispatchRequest {
  baseUrl: string;
  apiKeyEnv: string;
  model: string;
  sendSessionHeader: boolean;
  providerCostUnit: ProviderCostUnit | null;
}

export interface AttemptDispatchCommand {
  benchmarkId: string;
  resultId: string;
  providerId: string;
  request: AttemptDispatchRequest;
}

export interface AttemptRunnerDependencies {
  gateway: ChatCompletionsGateway;
  repository: BenchmarkRepository;
  clock: Clock;
  eventBus: EventBus;
  resultCompleter: ResultCompleter;
  onUnhandledFailure?: (context: { benchmarkId: string; resultId: string }, error: unknown) => void;
}

const CHECKPOINT_INTERVAL_MS = 1000;

export class AttemptRunner {
  constructor(private readonly dependencies: AttemptRunnerDependencies) {}

  async execute(command: AttemptDispatchCommand): Promise<void> {
    try {
      await this.run(command);
    } catch (error) {
      await this.completeAsUnexpectedFailure(command, error);
    }
  }

  private async run(command: AttemptDispatchCommand): Promise<void> {
    const benchmark = await this.loadBenchmark(command.benchmarkId);
    const result = benchmark.results.find((candidate) => candidate.id.value === command.resultId);
    if (result === undefined) {
      throw new ResultNotInBenchmark(command.resultId);
    }

    const updatedAt = this.dependencies.clock.nowIso();
    let latest = result.markRunning(updatedAt, updatedAt);
    benchmark.replaceResult(latest);
    await this.dependencies.repository.saveResultCheckpoint(latest);
    await this.publishResultUpdated(latest, benchmark);

    let lastCheckpointAt = this.dependencies.clock.monotonicMs();
    let writeChain: Promise<void> = Promise.resolve();
    const scheduleCheckpoint = (text: string): void => {
      const now = this.dependencies.clock.monotonicMs();
      if (now - lastCheckpointAt < CHECKPOINT_INTERVAL_MS) {
        return;
      }
      lastCheckpointAt = now;
      writeChain = writeChain
        .then(async () => {
          const checkpointedAt = this.dependencies.clock.nowIso();
          latest =
            latest.statusValue === 'running'
              ? latest.markStreamingWithPartialText(text, checkpointedAt)
              : latest.recordPartialText(text, checkpointedAt);
          benchmark.replaceResult(latest);
          await this.dependencies.repository.saveResultCheckpoint(latest);
          await this.publishResultUpdated(latest, benchmark);
        })
        .catch((error: unknown) => {
          this.dependencies.onUnhandledFailure?.(
            { benchmarkId: command.benchmarkId, resultId: command.resultId },
            error,
          );
        });
    };

    const settings = benchmark.commonSettings;
    const request: ChatCompletionsRequest = {
      baseUrl: command.request.baseUrl,
      apiKeyEnv: command.request.apiKeyEnv,
      model: command.request.model,
      prompt: benchmark.prompt,
      sendSessionHeader: command.request.sendSessionHeader,
      benchmarkId: command.benchmarkId,
      timeoutMs: settings.requestTimeoutMs,
      providerCostUnit: command.request.providerCostUnit,
      onProgress: scheduleCheckpoint,
    };

    const streamResult = await this.dependencies.gateway.execute(request);
    await writeChain;
    const finishedAt = this.dependencies.clock.nowIso();
    const usage = streamResult.usage === null
      ? TokenUsage.reported(null, null)
      : TokenUsage.reported(streamResult.usage.inputTokens, streamResult.usage.outputTokens);
    const providerCost =
      streamResult.providerCost === null
        ? null
        : ProviderReportedCost.fromValue(streamResult.providerCost.amount, streamResult.providerCost.unit);

    if (streamResult.ok) {
      const throughputValue =
        streamResult.firstTextAtMs === null
          ? null
          : MetricsCalculator.calculateGenerationThroughput(
              streamResult.firstTextAtMs,
              streamResult.endedAtMs,
              usage.outputTokens,
              true,
            );
      const throughput = throughputValue === null ? null : GenerationThroughput.fromValue(throughputValue);
      await this.complete(command, {
        kind: 'succeeded',
        responseText: streamResult.text,
        ttftMs: streamResult.ttftMs,
        totalMs: streamResult.totalMs,
        throughput,
        usage,
        providerCost,
        finishedAt,
      });
      return;
    }

    if (streamResult.category === 'timeout') {
      await this.complete(command, {
        kind: 'timedOut',
        responseText: streamResult.text,
        ttftMs: streamResult.ttftMs,
        totalMs: streamResult.totalMs,
        usage,
        providerCost,
        finishedAt,
      });
      return;
    }

    await this.complete(command, {
      kind: 'failed',
      category: ErrorCategory.fromValue(streamResult.category),
      message: streamResult.message,
      httpStatus: streamResult.httpStatus,
      requestId: streamResult.requestId,
      responseText: streamResult.text,
      ttftMs: streamResult.ttftMs,
      totalMs: streamResult.totalMs,
      usage,
      providerCost,
      finishedAt,
    });
  }

  private async complete(command: AttemptDispatchCommand, outcome: CompleteResultRequest['outcome']): Promise<void> {
    await this.dependencies.resultCompleter.execute({
      benchmarkId: command.benchmarkId,
      resultId: command.resultId,
      providerId: command.providerId,
      outcome,
    });
  }

  private async publishResultUpdated(result: BenchmarkResult, benchmark: Benchmark): Promise<void> {
    const primitives = result.toPrimitives();
    await this.dependencies.eventBus.publish([
      BenchmarkResultUpdatedDomainEvent.create(
        {
          benchmarkId: benchmark.id.value,
          resultId: primitives.id,
          status: primitives.status,
          responseText: primitives.responseText,
          error:
            primitives.errorCategory === null &&
            primitives.errorMessage === null &&
            primitives.providerHttpStatus === null &&
            primitives.providerRequestId === null
              ? null
              : {
                  category: primitives.errorCategory,
                  message: primitives.errorMessage,
                  httpStatus: primitives.providerHttpStatus,
                  requestId: primitives.providerRequestId,
                },
          ttftMs: primitives.ttftMs,
          totalMs: primitives.totalMs,
          generationTps: primitives.generationTps,
          inputTokens: primitives.inputTokens,
          outputTokens: primitives.outputTokens,
          usageSource: primitives.usageSource,
          estimatedCost: {
            amount: primitives.estimatedCostUsd,
            state: primitives.costState,
            reason: primitives.costUnavailableReason,
          },
          revision: primitives.revision,
          benchmarkRevision: benchmark.revision,
        },
        this.dependencies.clock.nowIso(),
      ),
    ]);
  }

  private async loadBenchmark(benchmarkId: string): Promise<Benchmark> {
    const benchmark = await this.dependencies.repository.find(BenchmarkId.fromValue(benchmarkId));
    if (benchmark === null) {
      throw new BenchmarkNotFound(benchmarkId);
    }
    return benchmark;
  }

  private async completeAsUnexpectedFailure(command: AttemptDispatchCommand, error: unknown): Promise<void> {
    try {
      const benchmark = await this.loadBenchmark(command.benchmarkId);
      const result = benchmark.results.find((candidate) => candidate.id.value === command.resultId);
      if (result === undefined) {
        throw new ResultNotInBenchmark(command.resultId);
      }
      if (isTerminal(result)) {
        return;
      }
      const primitives = result.toPrimitives();
      await this.dependencies.resultCompleter.execute({
        benchmarkId: command.benchmarkId,
        resultId: command.resultId,
        providerId: command.providerId,
        outcome: {
          kind: 'failed',
          category: ErrorCategory.unknown(),
          message: 'The attempt failed for an unexpected server reason',
          httpStatus: null,
          requestId: null,
          responseText: primitives.responseText,
          ttftMs: primitives.ttftMs,
          totalMs: primitives.totalMs,
          usage: TokenUsage.reported(null, null),
          providerCost: null,
          finishedAt: this.dependencies.clock.nowIso(),
        },
      });
    } catch (recoveryError) {
      this.dependencies.onUnhandledFailure?.(
        { benchmarkId: command.benchmarkId, resultId: command.resultId },
        { originalError: error, recoveryError },
      );
    }
  }
}

const TERMINAL_RESULT_STATUSES = new Set(['succeeded', 'failed', 'timed_out', 'interrupted']);

function isTerminal(result: BenchmarkResult): boolean {
  return TERMINAL_RESULT_STATUSES.has(result.statusValue);
}
