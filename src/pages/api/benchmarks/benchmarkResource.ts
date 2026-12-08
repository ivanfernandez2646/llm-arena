import type { BenchmarkPrimitives } from '../../../contexts/arena/benchmarking/domain/Benchmark';
import type { BenchmarkResultPrimitives } from '../../../contexts/arena/benchmarking/domain/BenchmarkResult';
import type { BenchmarkSummaryPrimitives } from '../../../contexts/arena/benchmarking/domain/BenchmarkSummary';
import type { BenchmarkListerResult } from '../../../contexts/arena/benchmarking/application/find/BenchmarkLister';
import { toPromptExcerpt } from './promptExcerpt';
import type { ProviderCostUnit } from '../../../contexts/arena/benchmarking/domain/ProviderReportedCost';
import type { ErrorCategoryValue } from '../../../contexts/arena/benchmarking/domain/ErrorCategory';
import type { ResultStatusValue } from '../../../contexts/arena/benchmarking/domain/ResultStatus';

export interface BenchmarkResultResource {
  id: string;
  benchmarkId: string;
  modelId: string | null;
  providerName: string;
  providerProtocol: string;
  modelDisplayName: string;
  externalModelId: string;
  priceId: string | null;
  inputRate: string | null;
  outputRate: string | null;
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
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    source: 'provider_reported' | 'none';
  };
  estimatedCost: {
    amount: string | null;
    state: 'calculated' | 'unavailable';
    reason: string | null;
  };
  providerReportedCost: { amount: string; unit: ProviderCostUnit } | null;
  startedAt: string | null;
  finishedAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface BenchmarkResource {
  id: string;
  prompt: string;
  commonSettings: unknown;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  revision: number;
  createdAt: string;
  results: BenchmarkResultResource[];
}

export interface BenchmarkSummaryResource {
  id: string;
  promptExcerpt: string;
  status: string;
  startedAt: string;
  modelCount: number;
}

export interface BenchmarkListResource {
  items: BenchmarkSummaryResource[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export function toBenchmarkSummaryResource(summary: BenchmarkSummaryPrimitives): BenchmarkSummaryResource {
  return {
    id: summary.id,
    promptExcerpt: toPromptExcerpt(summary.prompt),
    status: summary.status,
    startedAt: summary.startedAt,
    modelCount: summary.modelCount,
  };
}

export function toBenchmarkListResource(listing: BenchmarkListerResult): BenchmarkListResource {
  return {
    items: listing.items.map(toBenchmarkSummaryResource),
    page: listing.page,
    pageSize: listing.pageSize,
    totalItems: listing.totalItems,
    totalPages: listing.totalPages,
  };
}

export function toBenchmarkResource(benchmark: BenchmarkPrimitives): BenchmarkResource {
  return {
    id: benchmark.id,
    prompt: benchmark.prompt,
    commonSettings: benchmark.commonSettings,
    status: benchmark.status,
    startedAt: benchmark.startedAt,
    finishedAt: benchmark.finishedAt,
    revision: benchmark.revision,
    createdAt: benchmark.createdAt,
    results: benchmark.results.map(toBenchmarkResultResource),
  };
}

export function toBenchmarkResultResource(result: BenchmarkResultPrimitives): BenchmarkResultResource {
  return {
    id: result.id,
    benchmarkId: result.benchmarkId,
    modelId: result.modelId,
    providerName: result.providerNameSnapshot,
    providerProtocol: result.providerProtocolSnapshot,
    modelDisplayName: result.modelDisplayNameSnapshot,
    externalModelId: result.externalModelIdSnapshot,
    priceId: result.priceIdSnapshot,
    inputRate: result.inputRateSnapshot,
    outputRate: result.outputRateSnapshot,
    status: result.status,
    responseText: result.responseText,
    error:
      result.errorCategory === null && result.errorMessage === null && result.providerHttpStatus === null
        ? null
        : {
            category: result.errorCategory,
            message: result.errorMessage,
            httpStatus: result.providerHttpStatus,
            requestId: result.providerRequestId,
          },
    ttftMs: result.ttftMs,
    totalMs: result.totalMs,
    generationTps: result.generationTps,
    usage: {
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      source: result.usageSource,
    },
    estimatedCost: {
      amount: result.estimatedCostUsd,
      state: result.costState,
      reason: result.costUnavailableReason,
    },
    providerReportedCost:
      result.providerCost === null || result.providerCostUnit === null
        ? null
        : { amount: result.providerCost, unit: result.providerCostUnit },
    startedAt: result.startedAt,
    finishedAt: result.finishedAt,
    revision: result.revision,
    createdAt: result.createdAt,
    updatedAt: result.updatedAt,
  };
}
