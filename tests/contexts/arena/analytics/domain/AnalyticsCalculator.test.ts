import { describe, expect, it } from 'vitest';
import { AnalyticsCalculator } from '../../../../../src/contexts/arena/analytics/domain/AnalyticsCalculator';
import { AnalyticsSample } from '../../../../../src/contexts/arena/analytics/domain/AnalyticsSample';
import type { AnalyticsSamplePrimitives } from '../../../../../src/contexts/arena/analytics/domain/AnalyticsSample';

const STARTED_AT = '2026-12-03T10:00:00.000Z';

function sample(overrides: Partial<AnalyticsSamplePrimitives> = {}): AnalyticsSample {
  const primitives: AnalyticsSamplePrimitives = {
    resultId: overrides.resultId ?? crypto.randomUUID(),
    benchmarkId: overrides.benchmarkId ?? crypto.randomUUID(),
    benchmarkStartedAt: overrides.benchmarkStartedAt ?? STARTED_AT,
    modelId: overrides.modelId ?? 'model-alpha',
    providerId: overrides.providerId ?? 'provider-one',
    providerNameSnapshot: overrides.providerNameSnapshot ?? 'Provider One',
    modelDisplayNameSnapshot: overrides.modelDisplayNameSnapshot ?? 'Alpha Model',
    status: overrides.status ?? 'succeeded',
    errorCategory: overrides.errorCategory ?? null,
    ttftMs: overrides.ttftMs ?? null,
    totalMs: overrides.totalMs ?? null,
    generationTps: overrides.generationTps ?? null,
    inputTokens: overrides.inputTokens ?? null,
    outputTokens: overrides.outputTokens ?? null,
    estimatedCostUsd: overrides.estimatedCostUsd ?? null,
    costState: overrides.costState ?? 'unavailable',
    sourceRevision: overrides.sourceRevision ?? 3,
    projectedAt: overrides.projectedAt ?? '2026-12-03T10:01:00.000Z',
  };
  return AnalyticsSample.fromPrimitives(primitives);
}

describe('AnalyticsCalculator', () => {
  it('returns zero overall counts and no models for an empty population', () => {
    const calculation = AnalyticsCalculator.calculate([]);
    expect(calculation.overall).toEqual({ attempts: 0, results: 0 });
    expect(calculation.models).toEqual([]);
  });

  it('excludes samples without a model reference from model groups but keeps them in overall totals', () => {
    const calculation = AnalyticsCalculator.calculate([
      sample({ modelId: null, providerId: null, status: 'failed' }),
      sample(),
    ]);
    expect(calculation.overall.attempts).toBe(2);
    expect(calculation.overall.results).toBe(2);
    expect(calculation.models).toHaveLength(1);
    expect(calculation.models[0]?.toPrimitives().modelId).toBe('model-alpha');
  });

  describe('fixed dataset with known aggregates', () => {
    function dataset(): AnalyticsSample[] {
      return [
        sample({ resultId: 'r1', ttftMs: 100, totalMs: 1000, generationTps: '40', inputTokens: 10, outputTokens: 100, estimatedCostUsd: '0.001', costState: 'calculated' }),
        sample({ resultId: 'r2', ttftMs: 200, totalMs: 2000, generationTps: '50', inputTokens: 20, outputTokens: 200, estimatedCostUsd: '0.002', costState: 'calculated' }),
        sample({ resultId: 'r3', ttftMs: null, totalMs: 3000, generationTps: null, inputTokens: null, outputTokens: 300, costState: 'unavailable' }),
        sample({ resultId: 'r4', status: 'failed', errorCategory: 'rate_limit', ttftMs: 150, totalMs: 500, inputTokens: 5, outputTokens: 50, costState: 'unavailable' }),
        sample({ resultId: 'r5', status: 'timed_out', errorCategory: 'timeout', costState: 'unavailable' }),
      ];
    }

    it('computes reliability over every attempt with rates from the attempt population', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const reliability = model?.toPrimitives().reliability;
      expect(reliability?.attempts).toBe(5);
      expect(reliability?.successes).toBe(3);
      expect(reliability?.failures).toBe(2);
      expect(reliability?.successRate).toBeCloseTo(0.6, 10);
      expect(reliability?.errorRate).toBeCloseTo(0.4, 10);
      expect(reliability?.timeoutRate).toBeCloseTo(0.2, 10);
      expect(reliability?.timeoutCount).toBe(1);
      expect(reliability?.rateLimitCount).toBe(1);
      expect(reliability?.interruptedCount).toBe(0);
    });

    it('presents every stable error category including zero counts', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const counts = model?.toPrimitives().reliability.errorCategoryCounts;
      expect(Object.keys(counts ?? {}).sort()).toEqual(
        ['authentication', 'configuration', 'interrupted', 'invalid_response', 'network', 'provider', 'rate_limit', 'timeout', 'unknown'],
      );
      expect(counts).toEqual({
        configuration: 0,
        authentication: 0,
        rate_limit: 1,
        timeout: 1,
        network: 0,
        provider: 0,
        invalid_response: 0,
        interrupted: 0,
        unknown: 0,
      });
    });

    it('computes performance over the successful known-metric population only', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const performance = model?.toPrimitives().performance;

      expect(performance?.ttft).toEqual({
        knownCount: 2,
        missingCount: 1,
        min: 100,
        max: 200,
        mean: 150,
        p50: 150,
        p95: 195,
      });
      expect(performance?.totalTime).toEqual({
        knownCount: 3,
        missingCount: 0,
        min: 1000,
        max: 3000,
        mean: 2000,
        p50: 2000,
        p95: 2900,
      });
      expect(performance?.generationTps).toEqual({
        knownCount: 2,
        missingCount: 1,
        min: 40,
        max: 50,
        mean: 45,
        p50: 45,
        p95: 49.5,
      });
    });

    it('keeps a failed result with a valid TTFT out of the TTFT percentiles', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const ttft = model?.toPrimitives().performance?.ttft;
      expect(ttft?.knownCount).toBe(2);
      expect(ttft?.min).toBe(100);
      expect(ttft?.max).toBe(200);
    });

    it('sums token totals over genuinely reported usage including partial failures', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const usage = model?.toPrimitives().usage;
      expect(usage?.inputTokens).toEqual({ total: 35, knownCount: 3, missingCount: 2 });
      expect(usage?.outputTokens).toEqual({ total: 650, knownCount: 4, missingCount: 1 });
    });

    it('sums known decimal costs and reports the successful-known-cost mean with its denominator', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const cost = model?.toPrimitives().cost;
      expect(cost).toEqual({
        knownCount: 2,
        unavailableCount: 3,
        total: '0.003',
        meanPerSuccessfulResult: '0.0015',
        successfulKnownCount: 2,
      });
    });

    it('never carries provider-reported cost into the sample projection', () => {
      const [model] = AnalyticsCalculator.calculate(dataset()).models;
      const keys = Object.keys(model?.toPrimitives() ?? {});
      expect(keys).not.toContain('providerReportedCost');
      expect(keys).not.toContain('providerCost');
      const sampleKeys = Object.keys(AnalyticsSample.fromPrimitives({
        resultId: 'r1',
        benchmarkId: crypto.randomUUID(),
        benchmarkStartedAt: STARTED_AT,
        modelId: 'model-alpha',
        providerId: 'provider-one',
        providerNameSnapshot: 'Provider One',
        modelDisplayNameSnapshot: 'Alpha Model',
        status: 'succeeded',
        errorCategory: null,
        ttftMs: null,
        totalMs: null,
        generationTps: null,
        inputTokens: null,
        outputTokens: null,
        estimatedCostUsd: null,
        costState: 'unavailable',
        sourceRevision: 1,
        projectedAt: STARTED_AT,
      }).toPrimitives());
      expect(sampleKeys).not.toContain('providerCost');
      expect(sampleKeys).not.toContain('providerCostUnit');
    });
  });

  it('returns reliability-only data with null performance for a model without successful results', () => {
    const calculation = AnalyticsCalculator.calculate([
      sample({ status: 'failed', errorCategory: 'rate_limit' }),
      sample({ status: 'timed_out', errorCategory: 'timeout' }),
    ]);
    const [model] = calculation.models;
    expect(model?.toPrimitives().reliability.attempts).toBe(2);
    expect(model?.toPrimitives().reliability.successes).toBe(0);
    expect(model?.toPrimitives().reliability.successRate).toBe(0);
    expect(model?.toPrimitives().performance).toBeNull();
    expect(model?.toPrimitives().usage.inputTokens).toEqual({ total: null, knownCount: 0, missingCount: 2 });
    expect(model?.toPrimitives().cost).toEqual({
      knownCount: 0,
      unavailableCount: 2,
      total: null,
      meanPerSuccessfulResult: null,
      successfulKnownCount: 0,
    });
  });

  it('orders equal display names by provider name and then model id', () => {
    const calculation = AnalyticsCalculator.calculate([
      sample({ modelId: 'model-z', providerId: 'provider-zeta', providerNameSnapshot: 'Provider Zeta' }),
      sample({ modelId: 'model-b', providerId: 'provider-beta', providerNameSnapshot: 'Provider Beta' }),
      sample({ modelId: 'model-a', providerId: 'provider-beta', providerNameSnapshot: 'Provider Beta' }),
    ]);
    expect(calculation.models.map((model) => model.toPrimitives().modelId)).toEqual(['model-a', 'model-b', 'model-z']);
  });

  it('keeps historical snapshot labels even when they no longer match the catalog', () => {
    const calculation = AnalyticsCalculator.calculate([
      sample({ modelDisplayNameSnapshot: 'Old Display Name', providerNameSnapshot: 'Old Provider Name' }),
    ]);
    const [model] = calculation.models;
    expect(model?.toPrimitives().modelDisplayName).toBe('Old Display Name');
    expect(model?.toPrimitives().providerName).toBe('Old Provider Name');
  });
});
