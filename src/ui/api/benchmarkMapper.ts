import type { ErrorCategoryValue } from '../../contexts/arena/benchmarking/domain/ErrorCategory';
import type { ResultStatusValue } from '../../contexts/arena/benchmarking/domain/ResultStatus';
import type {
  BenchmarkResource,
  BenchmarkResultResource,
} from '../../pages/api/benchmarks/benchmarkResource';
import type {
  Benchmark,
  BenchmarkSettings,
  BenchmarkStatus,
  BenchmarkSummary,
  ErrorCategory,
  ModelMetrics,
  ModelResult,
  ResultError,
  ResultStatus,
} from '../domain/types';
import type { BenchmarkSummaryResource } from '../../pages/api/benchmarks/benchmarkResource';

export function toBenchmark(resource: BenchmarkResource): Benchmark {
  return {
    id: resource.id,
    createdAt: resource.createdAt,
    prompt: resource.prompt,
    settings: toSettings(resource.commonSettings),
    status: toBenchmarkStatus(resource.status),
    results: resource.results.map(toModelResult),
  };
}

function toSettings(commonSettings: unknown): BenchmarkSettings {
  const settings = commonSettings as Partial<BenchmarkSettings> | null;
  return {
    timeoutSeconds: settings?.timeoutSeconds ?? 0,
    maxOutputTokens: settings?.maxOutputTokens ?? 0,
  };
}

function toBenchmarkStatus(status: string): BenchmarkStatus {
  switch (status) {
    case 'running':
      return 'running';
    case 'succeeded':
      return 'succeeded';
    case 'partial_failure':
      return 'partial';
    case 'interrupted':
      return 'interrupted';
    default:
      return 'failed';
  }
}

function toModelResult(result: BenchmarkResultResource): ModelResult {
  return {
    id: result.id,
    modelId: result.modelId ?? '',
    snapshot: {
      providerId: '',
      providerName: result.providerName,
      displayName: result.modelDisplayName,
      nativeId: result.externalModelId,
      priceLabel: result.inputRate && result.outputRate ? `${result.inputRate} / ${result.outputRate}` : null,
    },
    status: toResultStatus(result.status),
    responseText: result.responseText ?? '',
    metrics: toMetrics(result),
    error: toResultError(result.error),
  };
}

function toResultStatus(status: ResultStatusValue): ResultStatus {
  switch (status) {
    case 'pending':
      return 'queued';
    case 'running':
      return 'running';
    case 'streaming':
      return 'streaming';
    case 'succeeded':
      return 'succeeded';
    case 'timed_out':
      return 'timed_out';
    case 'failed':
      return 'failed';
    case 'interrupted':
      return 'interrupted';
  }
}

function toMetrics(result: BenchmarkResultResource): ModelMetrics {
  return {
    ttftMs: result.ttftMs,
    totalMs: result.totalMs,
    genTokensPerSecond: result.generationTps === null ? null : Number(result.generationTps),
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    costUsd: result.estimatedCost.amount === null ? null : Number(result.estimatedCost.amount),
    providerReportedCostUsd: null,
  };
}

function toResultError(error: BenchmarkResultResource['error']): ResultError | null {
  if (error === null) return null;
  return {
    category: toErrorCategory(error.category),
    message: error.message ?? 'The provider request failed.',
  };
}

export function toBenchmarkSummary(resource: BenchmarkSummaryResource): BenchmarkSummary {
  return {
    id: resource.id,
    promptExcerpt: resource.promptExcerpt,
    status: toBenchmarkStatus(resource.status),
    startedAt: resource.startedAt,
    modelCount: resource.modelCount,
  };
}

function toErrorCategory(category: ErrorCategoryValue | null): ErrorCategory {
  switch (category) {
    case 'authentication':
    case 'configuration':
      return 'auth';
    case 'rate_limit':
      return 'rate_limit';
    case 'timeout':
      return 'timeout';
    case 'network':
      return 'network';
    case 'interrupted':
      return 'interrupted';
    default:
      return 'provider';
  }
}
