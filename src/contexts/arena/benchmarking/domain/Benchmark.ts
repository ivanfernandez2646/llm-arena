import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import type { DomainEvent } from '../../shared/domain/eventBus/DomainEvent';
import { CommonSettings, type CommonSettingsPrimitives } from './CommonSettings';
import { BenchmarkId } from './BenchmarkId';
import { BenchmarkResult, type BenchmarkResultPrimitives } from './BenchmarkResult';
import { BenchmarkStartedDomainEvent } from './BenchmarkStartedDomainEvent';
import { BenchmarkStatus, type BenchmarkStatusValue } from './BenchmarkStatus';
import { DuplicateModelResult } from './DuplicateModelResult';
import { InvalidBenchmarkOutcome } from './InvalidBenchmarkOutcome';
import { InvalidBenchmarkTransition } from './InvalidBenchmarkTransition';
import { Prompt } from './Prompt';
import { ResultNotInBenchmark } from './ResultNotInBenchmark';
import { ResultStatus, type ResultStatusValue } from './ResultStatus';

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

  static finalStatusFor(resultStatuses: ResultStatusValue[]): BenchmarkStatusValue {
    const succeeded = resultStatuses.filter((status) => status === 'succeeded');
    if (succeeded.length === resultStatuses.length) {
      return 'succeeded';
    }
    if (succeeded.length > 0) {
      return 'partial_failure';
    }
    if (resultStatuses.some((status) => status === 'interrupted')) {
      return 'interrupted';
    }
    return 'failed';
  }

  static fromPrimitives(primitives: BenchmarkPrimitives): Benchmark {    return new Benchmark(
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
    this.attempts = [...this.attempts, result];
  }

  override pullDomainEvents(): DomainEvent[] {
    this.recordStartedEvent();
    return super.pullDomainEvents();
  }

  private recordStartedEvent(): void {
    if (this.startedEventRecorded || this.attempts.length === 0) {
      return;
    }
    this.startedEventRecorded = true;
    this.record(
      BenchmarkStartedDomainEvent.create(
        {
          benchmarkId: this.id.value,
          prompt: this.promptVo.value,
          modelIds: this.attempts.map((attempt) => attempt.modelId ?? ''),
          startedAt: this.startedAt,
        },
        this.startedAt,
      ),
    );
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

  finalize(finishedAt: string): Benchmark {
    if (this.statusValue !== 'running') {
      throw new InvalidBenchmarkTransition(this.statusValue, 'final');
    }
    if (!this.attempts.every((result) => ResultStatus.fromValue(result.statusValue).isTerminal())) {
      throw new InvalidBenchmarkOutcome('a benchmark can only be finalized once every result is terminal');
    }
    return this.transition(this.finalStatusFor(this.attempts), finishedAt);
  }

  private finalStatusFor(attempts: BenchmarkResult[]): BenchmarkStatus {
    return BenchmarkStatus.fromValue(Benchmark.finalStatusFor(attempts.map((result) => result.statusValue)));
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
