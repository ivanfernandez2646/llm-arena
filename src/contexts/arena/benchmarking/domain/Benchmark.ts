import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { CommonSettings, type CommonSettingsPrimitives } from './CommonSettings';
import { BenchmarkId } from './BenchmarkId';
import { BenchmarkResult, type BenchmarkResultPrimitives } from './BenchmarkResult';
import { BenchmarkStartedDomainEvent } from './BenchmarkStartedDomainEvent';
import { BenchmarkStatus, type BenchmarkStatusValue } from './BenchmarkStatus';
import { DuplicateModelResult } from './DuplicateModelResult';
import { InvalidBenchmarkOutcome } from './InvalidBenchmarkOutcome';
import { Prompt } from './Prompt';
import { ResultNotInBenchmark } from './ResultNotInBenchmark';

export interface BenchmarkPrimitives {
  id: string;
  prompt: string;
  commonSettings: CommonSettingsPrimitives;
  status: BenchmarkStatusValue;
  startedAt: string;
  finishedAt: string | null;
  revision: number;
  createdAt: string;
  results: BenchmarkResultPrimitives[];
}

export interface CreateBenchmarkRequest {
  id: BenchmarkId;
  prompt: Prompt;
  commonSettings: CommonSettings;
  startedAt: string;
  createdAt: string;
}

export class Benchmark extends AggregateRoot<BenchmarkId> {
  private constructor(
    id: BenchmarkId,
    private readonly promptVo: Prompt,
    private readonly commonSettingsVo: CommonSettings,
    private readonly status: BenchmarkStatus,
    readonly startedAt: string,
    private readonly finishedAt: string | null,
    readonly revision: number,
    readonly createdAt: string,
    private attempts: BenchmarkResult[],
    private startedEventRecorded: boolean,
  ) {
    super(id);
  }

  static create(request: CreateBenchmarkRequest): Benchmark {
    return new Benchmark(
      request.id,
      request.prompt,
      request.commonSettings,
      BenchmarkStatus.running(),
      request.startedAt,
      null,
      0,
      request.createdAt,
      [],
      false,
    );
  }

  static fromPrimitives(primitives: BenchmarkPrimitives): Benchmark {
    return new Benchmark(
      BenchmarkId.fromValue(primitives.id),
      Prompt.fromValue(primitives.prompt),
      CommonSettings.fromValue(primitives.commonSettings),
      BenchmarkStatus.fromValue(primitives.status),
      primitives.startedAt,
      primitives.finishedAt,
      primitives.revision,
      primitives.createdAt,
      primitives.results.map((result) => BenchmarkResult.fromPrimitives(result)),
      true,
    );
  }

  recordAttempt(result: BenchmarkResult): void {
    const modelId = result.modelId;
    if (
      modelId !== null &&
      this.attempts.some((existing) => existing.modelId === modelId)
    ) {
      throw new DuplicateModelResult(modelId);
    }
    const attempts = [...this.attempts, result];
    const startedEventRecorded = this.startedEventRecorded || attempts.length > 0;
    const recordedEvent =
      this.startedEventRecorded
        ? null
        : BenchmarkStartedDomainEvent.create(
            {
              benchmarkId: this.id.value,
              prompt: this.promptVo.value,
              modelIds: attempts.map((attempt) => attempt.modelId ?? ''),
              startedAt: this.startedAt,
            },
            this.startedAt,
          );

    this.attempts = attempts;
    this.startedEventRecorded = startedEventRecorded;
    if (recordedEvent !== null) {
      this.record(recordedEvent);
    }
  }

  get prompt(): string {
    return this.promptVo.value;
  }

  replaceResult(result: BenchmarkResult): void {
    const index = this.attempts.findIndex((attempt) => attempt.id.value === result.id.value);
    if (index === -1) {
      throw new ResultNotInBenchmark(result.id.value);
    }
    this.attempts = [...this.attempts];
    this.attempts[index] = result;
  }

  get commonSettings(): CommonSettingsPrimitives {
    return this.commonSettingsVo.primitives;
  }

  get statusValue(): BenchmarkStatusValue {
    return this.status.value;
  }

  get results(): BenchmarkResult[] {
    return [...this.attempts];
  }

  markSucceeded(finishedAt: string): Benchmark {
    if (!this.attempts.every((result) => result.statusValue === 'succeeded')) {
      throw new InvalidBenchmarkOutcome('a benchmark can only succeed when every result succeeded');
    }
    return this.transition(BenchmarkStatus.succeeded(), finishedAt);
  }

  markFailed(finishedAt: string): Benchmark {
    const succeeded = this.attempts.filter((result) => result.statusValue === 'succeeded').length;
    const status = succeeded > 0 ? BenchmarkStatus.partialFailure() : BenchmarkStatus.failed();
    return this.transition(status, finishedAt);
  }

  private transition(status: BenchmarkStatus, finishedAt: string): Benchmark {
    return new Benchmark(
      this.id,
      this.promptVo,
      this.commonSettingsVo,
      status,
      this.startedAt,
      finishedAt,
      this.revision + 1,
      this.createdAt,
      this.attempts,
      this.startedEventRecorded,
    );
  }

  toPrimitives(): BenchmarkPrimitives {
    return {
      id: this.id.value,
      prompt: this.promptVo.value,
      commonSettings: this.commonSettingsVo.primitives,
      status: this.status.value,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      revision: this.revision,
      createdAt: this.createdAt,
      results: this.attempts.map((result) => result.toPrimitives()),
    };
  }
}
