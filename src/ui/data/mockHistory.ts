import { benchmarkStatusFor, createModelPlan, resultAt } from '../domain/runSimulation';
import { resolveRunTargets } from '../domain/runTarget';
import type { Benchmark, Catalog, CatalogModel } from '../domain/types';
import { REFERENCE_NOW_ISO } from './mockCatalog';

const HISTORY_SIZE = 42;
const HISTORY_SPAN_MS = 120 * 86_400_000;
const JITTER_MS = 43_200_000;
const HISTORY_SEED = 20261203;
const NEW_SETTINGS_COUNT = 12;

const HISTORY_MODEL_IDS = [
  'gpt-4.1',
  'gpt-4.1-mini',
  'claude-sonnet-4-5',
  'claude-haiku-4-5',
  'mistral-large',
  'mistral-small',
  'llama-3.3-70b',
];

const PROMPTS = [
  'Explain the trade-offs between optimistic and pessimistic locking in a multi-user web application.',
  'Write a SQL query that returns the top five customers by revenue in the last 90 days, excluding refunds.',
  'Summarize this changelog for a non-technical audience: fixed login redirect loop, added CSV export, deprecated v1 webhooks.',
  'Draft a polite follow-up email to a vendor whose invoice is 14 days overdue.',
  'Suggest three ways to reduce p95 latency in a Node.js API that calls two downstream services.',
  'Classify the sentiment of these support tickets and return JSON with label and confidence.',
  'Translate the following release note into Spanish and keep product names untouched.',
  'Given an array of intervals, write a function that merges overlapping ones and explain its complexity.',
];

/** Small deterministic PRNG so the mock history is identical on the server and in the browser. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDistinct<T>(items: readonly T[], count: number, random: () => number): T[] {
  const pool = [...items];
  const picked: T[] = [];
  while (picked.length < count && pool.length > 0) {
    const [item] = pool.splice(Math.floor(random() * pool.length), 1);
    if (item === undefined) break;
    picked.push(item);
  }
  return picked;
}

function cyclicItem<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error('Cannot read from an empty list');
  return item;
}

export function buildHistory(catalog: Catalog): Benchmark[] {
  const random = createSeededRandom(HISTORY_SEED);
  const referenceMs = Date.parse(REFERENCE_NOW_ISO);
  const candidates: CatalogModel[] = catalog.models.filter(model => HISTORY_MODEL_IDS.includes(model.id));

  return Array.from({ length: HISTORY_SIZE }, (_, index) => {
    const createdAt = new Date(
      referenceMs - (index * HISTORY_SPAN_MS) / HISTORY_SIZE - Math.floor(random() * JITTER_MS),
    ).toISOString();
    const day = createdAt.slice(0, 10);
    const id = `bm-${String(HISTORY_SIZE - index).padStart(4, '0')}`;
    const prompt = cyclicItem(PROMPTS, index);
    const settings =
      index < NEW_SETTINGS_COUNT
        ? { timeoutSeconds: 30, maxOutputTokens: 1024 }
        : { timeoutSeconds: 60, maxOutputTokens: 2048 };

    const modelCount = 2 + Math.floor(random() * 4);
    const modelIds = pickDistinct(candidates, modelCount, random).map(model => model.id);
    const targets = resolveRunTargets(catalog, modelIds, day);

    const results = targets
      .map((target, position) =>
        createModelPlan({
          resultId: `${id}-r${position + 1}`,
          modelId: target.model.id,
          snapshot: target.snapshot,
          pricing: target.pricing,
          providerReportsCost: target.providerReportsCost,
          prompt,
          random,
        }),
      )
      .map(plan => resultAt(plan, Number.POSITIVE_INFINITY));

    return {
      id,
      createdAt,
      prompt,
      settings,
      status: benchmarkStatusFor(results),
      results,
    };
  });
}
