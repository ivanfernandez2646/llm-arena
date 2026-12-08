import type { CostState, CostUnavailableReason } from '../../shared/domain/CostValue';
import { CostValue } from '../../shared/domain/CostValue';
import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';
import { BenchmarkResultId } from './BenchmarkResultId';
import { CatalogSnapshot } from './CatalogSnapshot';
import { ErrorCategory, type ErrorCategoryValue } from './ErrorCategory';
import { GenerationThroughput } from './GenerationThroughput';
import { PriceSnapshot, type PriceSnapshotPrimitives } from './PriceSnapshot';
import { ProviderReportedCost, type ProviderCostUnit } from './ProviderReportedCost';
import { ResultStatus, type ResultStatusValue } from './ResultStatus';
import { TokenUsage } from './TokenUsage';
import { TotalTime } from './TotalTime';
import { Ttft } from './Ttft';
import { InvalidBenchmarkTransition } from './InvalidBenchmarkTransition';

export interface BenchmarkResultPrimitives {
  id: string;
  benchmarkId: string;
  modelId: string | null;
  providerNameSnapshot: string;
  providerProtocolSnapshot: string;
  modelDisplayNameSnapshot: string;
  externalModelIdSnapshot: string;
  priceIdSnapshot: string | null;
  inputRateSnapshot: string | null;
  outputRateSnapshot: string | null;
  status: ResultStatusValue;
  responseText: string | null;
  errorCategory: ErrorCategoryValue | null;
  errorMessage: string | null;
  providerHttpStatus: number | null;
  providerRequestId: string | null;
  ttftMs: number | null;
  totalMs: number | null;
  generationTps: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  usageSource: 'provider_reported' | 'none';
  estimatedCostUsd: string | null;
  costState: CostState;
  costUnavailableReason: CostUnavailableReason | null;
  providerCost: string | null;
  providerCostUnit: ProviderCostUnit | null;
  startedAt: string | null;
  finishedAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBenchmarkResultRequest {
  id: BenchmarkResultId;
  benchmarkId: string;
  modelId: string;
  catalogSnapshot: CatalogSnapshot;
  priceSnapshot: PriceSnapshot;
  createdAt: string;
}

export interface BenchmarkResultSuccessChanges {
  responseText: string | null;
  ttft: Ttft;
  totalTime: TotalTime;
  throughput: GenerationThroughput | null;
  usage: TokenUsage | undefined;
  cost: CostValue;
  providerCost: ProviderReportedCost | null;
  finishedAt: string;
}

export interface BenchmarkResultFailureChanges {
  category: ErrorCategory;
  message: string | null;
  providerHttpStatus: number | null;
  providerRequestId: string | null;
  responseText: string | null;
  ttft: Ttft;
  totalTime: TotalTime;
  usage: TokenUsage | undefined;
  cost: CostValue | null;
  providerCost: ProviderReportedCost | null;
  finishedAt: string;
}

export interface BenchmarkResultTimeoutChanges {
  responseText: string | null;
  ttft: Ttft;
  totalTime: TotalTime;
  usage: TokenUsage | undefined;
  cost: CostValue | null;
  providerCost: ProviderReportedCost | null;
  finishedAt: string;
}

export class BenchmarkResult extends AggregateRoot<BenchmarkResultId> {
  private constructor(
    id: BenchmarkResultId,
    readonly benchmarkId: string,
    readonly modelId: string | null,
    private readonly catalogSnapshot: CatalogSnapshot,
    private readonly priceSnapshot: PriceSnapshot,
    private status: ResultStatus,
    private responseText: string | null,
    private errorCategory: ErrorCategory | null,
    private errorMessage: string | null,
    private providerHttpStatus: number | null,
    private providerRequestId: string | null,
    private ttft: Ttft,
    private totalTime: TotalTime,
    private throughput: GenerationThroughput | null,
    private usage: TokenUsage,
    private estimatedCost: CostValue | null,
    private providerCost: ProviderReportedCost | null,
    private startedAt: string | null,
    private finishedAt: string | null,
    readonly revision: number,
    readonly createdAt: string,
    private updatedAt: string,
  ) {
    super(id);
  }

  static create(request: CreateBenchmarkResultRequest): BenchmarkResult {
    return new BenchmarkResult(
      request.id,
      request.benchmarkId,
      request.modelId,
      request.catalogSnapshot,
      request.priceSnapshot,
      ResultStatus.pending(),
      null,
      null,
      null,
      null,
      null,
      Ttft.fromValue(null),
      TotalTime.fromValue(null),
      null,
      TokenUsage.fromPrimitives({ inputTokens: null, outputTokens: null, source: 'none' }),
      null,
      null,
      null,
      null,
      0,
      request.createdAt,
      request.createdAt,
    );
  }

  static fromPrimitives(primitives: BenchmarkResultPrimitives): BenchmarkResult {
    const catalogSnapshot = CatalogSnapshot.fromPrimitives({
      providerName: primitives.providerNameSnapshot,
      providerProtocol: primitives.providerProtocolSnapshot,
      modelDisplayName: primitives.modelDisplayNameSnapshot,
      externalModelId: primitives.externalModelIdSnapshot,
    });
    const priceSnapshot = PriceSnapshot.fromPrimitives({
      priceId: primitives.priceIdSnapshot,
      inputRate: primitives.inputRateSnapshot,
      outputRate: primitives.outputRateSnapshot,
    });
    const status = ResultStatus.fromValue(primitives.status);
    const usage = TokenUsage.fromPrimitives({
      inputTokens: primitives.inputTokens,
      outputTokens: primitives.outputTokens,
      source: primitives.usageSource,
    });
    validateCostScalars(
      primitives.costState,
      primitives.estimatedCostUsd,
      primitives.costUnavailableReason,
    );
    if (primitives.providerCost === null !== (primitives.providerCostUnit === null)) {
      throw new InvalidArgumentError('A provider-reported cost carries an amount and a unit together');
    }
    const providerCost =
      primitives.providerCost !== null && primitives.providerCostUnit !== null
        ? ProviderReportedCost.fromValue(primitives.providerCost, primitives.providerCostUnit)
        : null;
    const estimatedCost =
      primitives.costState === 'calculated'
        ? CostValue.calculated(primitives.estimatedCostUsd as string)
        : primitives.costUnavailableReason === null
          ? null
          : CostValue.unavailable(primitives.costUnavailableReason);
    return new BenchmarkResult(
      BenchmarkResultId.fromValue(primitives.id),
      BenchmarkResultId.fromValue(primitives.benchmarkId).value,
      primitives.modelId,
      catalogSnapshot,
      priceSnapshot,
      status,
      primitives.responseText,
      primitives.errorCategory === null ? null : ErrorCategory.fromValue(primitives.errorCategory),
      primitives.errorMessage,
      primitives.providerHttpStatus,
      primitives.providerRequestId,
      Ttft.fromValue(primitives.ttftMs),
      TotalTime.fromValue(primitives.totalMs),
      primitives.generationTps === null
        ? null
        : GenerationThroughput.fromValue(primitives.generationTps),
      usage,
      estimatedCost,
      providerCost,
      primitives.startedAt,
      primitives.finishedAt,
      primitives.revision,
      primitives.createdAt,
      primitives.updatedAt,
    );
  }

  get statusValue(): ResultStatusValue {
    return this.status.value;
  }

  get priceSnapshotPrimitives(): PriceSnapshotPrimitives {
    return this.priceSnapshot.primitives;
  }

  get responseTextValue(): string | null {
    return this.responseText;
  }

  markRunning(startedAt: string, updatedAt: string): BenchmarkResult {
    this.assertTransition('running');
    return this.clone({ status: ResultStatus.running(), startedAt }, updatedAt);
  }

  markStreaming(updatedAt: string): BenchmarkResult {
    this.assertTransition('streaming');
    return this.clone({ status: ResultStatus.streaming() }, updatedAt);
  }

  markStreamingWithPartialText(responseText: string, updatedAt: string): BenchmarkResult {
    this.assertTransition('streaming');
    return this.clone({ status: ResultStatus.streaming(), responseText }, updatedAt);
  }

  recordPartialText(responseText: string, updatedAt: string): BenchmarkResult {
    if (this.status.isTerminal()) {
      throw new InvalidBenchmarkTransition(this.status.value, `partial text on ${this.status.value}`);
    }
    return this.clone({ responseText }, updatedAt);
  }

  markSucceeded(changes: BenchmarkResultSuccessChanges, updatedAt: string): BenchmarkResult {
    this.assertTransition('succeeded');
    return this.clone(
      {
        status: ResultStatus.fromValue('succeeded'),
        responseText: changes.responseText,
        ttft: changes.ttft,
        totalTime: changes.totalTime,
        throughput: changes.throughput,
        usage: changes.usage,
        estimatedCost: changes.cost,
        providerCost: changes.providerCost,
        finishedAt: changes.finishedAt,
      },
      updatedAt,
    );
  }

  markFailed(changes: BenchmarkResultFailureChanges, updatedAt: string): BenchmarkResult {
    this.assertTransition('failed');
    return this.clone(
      {
        status: ResultStatus.fromValue('failed'),
        errorCategory: changes.category,
        errorMessage: changes.message,
        providerHttpStatus: changes.providerHttpStatus,
        providerRequestId: changes.providerRequestId,
        responseText: changes.responseText,
        ttft: changes.ttft,
        totalTime: changes.totalTime,
        usage: changes.usage,
        estimatedCost: changes.cost,
        providerCost: changes.providerCost,
        finishedAt: changes.finishedAt,
      },
      updatedAt,
    );
  }

  markTimedOut(changes: BenchmarkResultTimeoutChanges, updatedAt: string): BenchmarkResult {
    this.assertTransition('timed_out');
    return this.clone(
      {
        status: ResultStatus.fromValue('timed_out'),
        errorCategory: ErrorCategory.timeout(),
        errorMessage: null,
        responseText: changes.responseText,
        ttft: changes.ttft,
        totalTime: changes.totalTime,
        usage: changes.usage,
        estimatedCost: changes.cost,
        providerCost: changes.providerCost,
        finishedAt: changes.finishedAt,
      },
      updatedAt,
    );
  }

  markInterrupted(finishedAt: string, updatedAt: string): BenchmarkResult {
    this.assertTransition('interrupted');
    return this.clone(
      {
        status: ResultStatus.fromValue('interrupted'),
        errorCategory: ErrorCategory.interrupted(),
        errorMessage: 'The attempt was interrupted before it could finish',
        finishedAt,
      },
      updatedAt,
    );
  }

  private assertTransition(to: ResultStatusValue): void {
    const from = this.status.value;
    const allowed =
      (from === 'pending' && to === 'running') ||
      (from === 'running' && to === 'streaming') ||
      (from === 'running' && to === 'succeeded') ||
      (from === 'streaming' && to === 'succeeded') ||
      (from === 'running' && to === 'failed') ||
      (from === 'streaming' && to === 'failed') ||
      (from === 'running' && to === 'timed_out') ||
      (from === 'streaming' && to === 'timed_out') ||
      (from === 'pending' && to === 'interrupted') ||
      (from === 'running' && to === 'interrupted') ||
      (from === 'streaming' && to === 'interrupted');
    if (!allowed) {
      throw new InvalidBenchmarkTransition(from, to);
    }
  }

  private clone(
    changes: {
      status?: ResultStatus;
      responseText?: string | null;
      errorCategory?: ErrorCategory | null;
      errorMessage?: string | null;
      providerHttpStatus?: number | null;
      providerRequestId?: string | null;
      ttft?: Ttft;
      totalTime?: TotalTime;
      throughput?: GenerationThroughput | null;
      usage?: TokenUsage | undefined;
      estimatedCost?: CostValue | null;
      providerCost?: ProviderReportedCost | null;
      startedAt?: string | null;
      finishedAt?: string | null;
    },
    updatedAt: string,
  ): BenchmarkResult {
    return new BenchmarkResult(
      this.id,
      this.benchmarkId,
      this.modelId,
      this.catalogSnapshot,
      this.priceSnapshot,
      changes.status ?? this.status,
      changes.responseText ?? this.responseText,
      'errorCategory' in changes ? (changes.errorCategory as ErrorCategory | null) : this.errorCategory,
      'errorMessage' in changes ? (changes.errorMessage as string | null) : this.errorMessage,
      'providerHttpStatus' in changes
        ? (changes.providerHttpStatus as number | null)
        : this.providerHttpStatus,
      'providerRequestId' in changes
        ? (changes.providerRequestId as string | null)
        : this.providerRequestId,
      changes.ttft ?? this.ttft,
      changes.totalTime ?? this.totalTime,
      'throughput' in changes ? (changes.throughput as GenerationThroughput | null) : this.throughput,
      changes.usage === undefined ? this.usage : (changes.usage as TokenUsage),
      'estimatedCost' in changes ? (changes.estimatedCost as CostValue | null) : this.estimatedCost,
      'providerCost' in changes
        ? (changes.providerCost as ProviderReportedCost | null)
        : this.providerCost,
      'startedAt' in changes ? (changes.startedAt as string | null) : this.startedAt,
      'finishedAt' in changes ? (changes.finishedAt as string | null) : this.finishedAt,
      this.revision + 1,
      this.createdAt,
      updatedAt,
    );
  }

  toPrimitives(): BenchmarkResultPrimitives {
    return {
      id: this.id.value,
      benchmarkId: this.benchmarkId,
      modelId: this.modelId,
      providerNameSnapshot: this.catalogSnapshot.primitives.providerName,
      providerProtocolSnapshot: this.catalogSnapshot.primitives.providerProtocol,
      modelDisplayNameSnapshot: this.catalogSnapshot.primitives.modelDisplayName,
      externalModelIdSnapshot: this.catalogSnapshot.primitives.externalModelId,
      priceIdSnapshot: this.priceSnapshot.primitives.priceId,
      inputRateSnapshot: this.priceSnapshot.primitives.inputRate,
      outputRateSnapshot: this.priceSnapshot.primitives.outputRate,
      status: this.status.value,
      responseText: this.responseText,
      errorCategory: this.errorCategory?.value ?? null,
      errorMessage: this.errorMessage,
      providerHttpStatus: this.providerHttpStatus,
      providerRequestId: this.providerRequestId,
      ttftMs: this.ttft.ms,
      totalMs: this.totalTime.ms,
      generationTps: this.throughput?.tokensPerSecond ?? null,
      inputTokens: this.usage.inputTokens,
      outputTokens: this.usage.outputTokens,
      usageSource: this.usage.source,
      estimatedCostUsd: this.estimatedCost?.amount ?? null,
      costState: this.estimatedCost === null ? 'unavailable' : this.estimatedCost.state,
      costUnavailableReason: this.estimatedCost === null ? null : this.estimatedCost.reason,
      providerCost: this.providerCost?.amount ?? null,
      providerCostUnit: this.providerCost?.unit ?? null,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      revision: this.revision,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

const COST_UNAVAILABLE_REASONS = ['missing_price', 'missing_usage', 'no_usage'];

function validateCostScalars(
  state: CostState,
  amount: string | null,
  reason: CostUnavailableReason | null,
): void {
  if (state === 'calculated') {
    if (amount === null) {
      throw new InvalidArgumentError('A calculated cost must carry an amount');
    }
    return;
  }
  if (amount !== null) {
    throw new InvalidArgumentError('An unavailable cost must not carry an amount');
  }
  if (reason !== null && !COST_UNAVAILABLE_REASONS.includes(reason)) {
    throw new InvalidArgumentError(`"${reason}" is not a valid cost unavailability reason`);
  }
}
