import { benchmarkStatusFor, createModelPlan, resultAt, type ModelPlan, type PlanOverride } from './runSimulation';
import { resolveRunTargets } from './runTarget';
import type { Benchmark, Catalog, RunRequest } from './types';

const DEMO_STREAM_DROP_MS = 2500;
const DEFAULT_SETTINGS = { timeoutSeconds: 60, maxOutputTokens: 2048 };

export interface StartedBenchmark {
  benchmark: Benchmark;
  plans: ModelPlan[];
  dropStreamAtMs: number | null;
}

interface StartBenchmarkInput {
  id: string;
  createdAt: string;
  catalog: Catalog;
  request: RunRequest;
  day: string;
  random: () => number;
}

export function startBenchmark({ id, createdAt, catalog, request, day, random }: StartBenchmarkInput): StartedBenchmark {
  const plans = resolveRunTargets(catalog, request.modelIds, day).map((target, position) =>
    createModelPlan({
      resultId: `${id}-r${position + 1}`,
      modelId: target.model.id,
      snapshot: target.snapshot,
      pricing: target.pricing,
      providerReportsCost: target.providerReportsCost,
      prompt: request.prompt,
      random,
      override: request.simulateFailures ? demoOverrideFor(position) : undefined,
    }),
  );
  const results = plans.map(plan => resultAt(plan, 0));

  return {
    benchmark: {
      id,
      createdAt,
      prompt: request.prompt,
      settings: DEFAULT_SETTINGS,
      status: benchmarkStatusFor(results),
      results,
    },
    plans,
    dropStreamAtMs: request.simulateFailures ? DEMO_STREAM_DROP_MS : null,
  };
}

/** Demo-only scripted outcomes so the failure states are visible without a real provider. */
function demoOverrideFor(position: number): PlanOverride | undefined {
  if (position === 0) return { outcome: 'failed', category: 'rate_limit' };
  if (position === 1) return { outcome: 'timed_out' };
  return undefined;
}
