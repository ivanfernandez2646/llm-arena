import { beforeAll, describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

interface BenchmarkSummaryResource {
  id: string;
  promptExcerpt: string;
  status: string;
  startedAt: string;
  modelCount: number;
}

interface BenchmarkListResource {
  items: BenchmarkSummaryResource[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

interface BenchmarkResultResource {
  id: string;
  status: string;
  responseText: string | null;
}

interface BenchmarkResource {
  id: string;
  prompt: string;
  status: string;
  results: BenchmarkResultResource[];
}

const json = { 'content-type': 'application/json' };
const unique = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;
const MISSING_CREDENTIAL_ENV = 'LLM_ARENA_DEFINITELY_UNCONFIGURED_E2E_KEY';
const createdIds: string[] = [];
let longPromptId = '';

async function createModel(payload: { providerId: string; displayName: string }): Promise<{ id: string }> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ ...payload, externalModelId: `history-${crypto.randomUUID().slice(0, 8)}` }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string };
}

async function createProviderWithModel(displayName: string): Promise<{ provider: { id: string; apiKeyEnv: string }; model: { id: string } }> {
  const providerResponse = await fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      name: unique('History Provider'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    }),
  });
  expect(providerResponse.status).toBe(201);
  const provider = (await providerResponse.json()) as { id: string; apiKeyEnv: string };
  const model = await createModel({ providerId: provider.id, displayName });
  return { provider, model };
}

async function postBenchmark(prompt: string, modelIds: string[]): Promise<BenchmarkResource> {
  const response = await fetch(`${arenaBaseUrl()}/api/benchmarks`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ prompt, modelIds }),
  });
  expect(response.status).toBe(202);
  return (await response.json()) as BenchmarkResource;
}

async function waitForTerminal(benchmarkId: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const response = await fetch(`${arenaBaseUrl()}/api/benchmarks/${benchmarkId}`);
    expect(response.status).toBe(200);
    const benchmark = (await response.json()) as BenchmarkResource;
    const statuses = benchmark.results.map((result) => result.status);
    if (statuses.length > 0 && statuses.every((status) => ['succeeded', 'failed', 'timed_out'].includes(status))) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`benchmark ${benchmarkId} did not reach a terminal state within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function getBenchmarks(query: string): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/benchmarks${query}`);
}

async function getBenchmark(id: string): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/benchmarks/${id}`);
}

describe('GET /api/benchmarks history list', () => {
  beforeAll(async () => {
    const first = await createProviderWithModel('History Model A');
    const second = await createProviderWithModel('History Model B');

    const shortPromptBenchmark = await postBenchmark('Short prompt for history', [first.model.id, second.model.id]);
    createdIds.push(shortPromptBenchmark.id);
    await waitForTerminal(shortPromptBenchmark.id);

    const twoMore = await createProviderWithModel('History Model C');
    const laterBenchmark = await postBenchmark('A later comparison', [twoMore.model.id, first.model.id]);
    createdIds.push(laterBenchmark.id);
    await waitForTerminal(laterBenchmark.id);

    const longPrompt = 'Long prompt '.repeat(40).trim();
    const longPromptBenchmark = await postBenchmark(longPrompt, [first.model.id]);
    longPromptId = longPromptBenchmark.id;
    createdIds.push(longPromptId);
    await waitForTerminal(longPromptId);
  });

  it('returns the default pagination envelope with summary snapshots that omit response text', async () => {
    const response = await getBenchmarks('?pageSize=100');
    expect(response.status).toBe(200);
    const body = (await response.json()) as BenchmarkListResource;

    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(100);
    expect(body.totalItems).toBeGreaterThanOrEqual(createdIds.length);
    expect(body.totalPages).toBe(Math.ceil(body.totalItems / body.pageSize));
    expect(body.items.length).toBeLessThanOrEqual(100);

    const ours = body.items.filter((item) => createdIds.includes(item.id));
    expect(ours).toHaveLength(createdIds.length);
    for (const item of ours) {
      expect(Object.keys(item).sort()).toEqual([
        'id',
        'modelCount',
        'promptExcerpt',
        'startedAt',
        'status',
      ]);
      expect(JSON.stringify(item)).not.toContain('responseText');
      expect(item.promptExcerpt.length).toBeLessThanOrEqual(140);
      expect(item.modelCount).toBeGreaterThan(0);
      expect(['succeeded', 'partial_failure', 'failed', 'timed_out', 'running', 'interrupted']).toContain(item.status);
    }

    const longPromptItem = body.items.find((item) => item.id === longPromptId);
    expect(longPromptItem?.promptExcerpt.endsWith('…')).toBe(true);
    expect(longPromptItem?.promptExcerpt.length).toBe(140);

    const shortPromptItem = body.items.find((item) => item.id === createdIds[0]);
    expect(shortPromptItem?.promptExcerpt).toBe('Short prompt for history');
  });

  it('orders items by startedAt DESC so the last started benchmark appears first', async () => {
    const response = await getBenchmarks('?pageSize=100');
    const body = (await response.json()) as BenchmarkListResource;

    const ours = body.items.filter((item) => createdIds.includes(item.id));
    expect(ours[0]?.id).toBe(createdIds[2]);
    expect(ours[ours.length - 1]?.id).toBe(createdIds[0]);

    for (let index = 1; index < body.items.length; index += 1) {
      const previous = body.items[index - 1] as BenchmarkSummaryResource;
      const current = body.items[index] as BenchmarkSummaryResource;
      const ordering = previous.startedAt.localeCompare(current.startedAt);
      expect(ordering).toBeGreaterThanOrEqual(0);
      if (ordering === 0) {
        expect(previous.id > current.id).toBe(true);
      }
    }
  });

  it('paginates with explicit page and page size', async () => {
    const firstPage = await getBenchmarks('?page=1&pageSize=2');
    expect(firstPage.status).toBe(200);
    const firstBody = (await firstPage.json()) as BenchmarkListResource;
    expect(firstBody.page).toBe(1);
    expect(firstBody.pageSize).toBe(2);
    expect(firstBody.items).toHaveLength(2);
    expect(firstBody.totalPages).toBe(Math.ceil(firstBody.totalItems / 2));

    const secondPage = await getBenchmarks('?page=2&pageSize=2');
    expect(secondPage.status).toBe(200);
    const secondBody = (await secondPage.json()) as BenchmarkListResource;
    expect(secondBody.page).toBe(2);
    expect(secondBody.pageSize).toBe(2);
    expect(secondBody.totalItems).toBe(firstBody.totalItems);
    const expectedSecondCount = Math.max(0, Math.min(2, firstBody.totalItems - 2));
    expect(secondBody.items).toHaveLength(expectedSecondCount);
    for (const item of secondBody.items) {
      expect(firstBody.items.map((first) => first.id)).not.toContain(item.id);
    }
  });

  it('filters by the failed status of these credential-less benchmarks', async () => {
    const response = await getBenchmarks('?status=failed&pageSize=100');
    expect(response.status).toBe(200);
    const body = (await response.json()) as BenchmarkListResource;

    for (const item of body.items) {
      expect(item.status).toBe('failed');
    }
    const ours = body.items.filter((item) => createdIds.includes(item.id));
    expect(ours).toHaveLength(createdIds.length);

    const succeeded = await getBenchmarks('?status=succeeded&pageSize=100');
    const succeededBody = (await succeeded.json()) as BenchmarkListResource;
    const succeededOurs = succeededBody.items.filter((item) => createdIds.includes(item.id));
    expect(succeededOurs).toEqual([]);

    const empty = await getBenchmarks('?status=partial_failure&pageSize=100');
    expect(empty.status).toBe(200);
    const emptyBody = (await empty.json()) as BenchmarkListResource;
    for (const item of emptyBody.items) {
      expect(item.status).toBe('partial_failure');
    }
  });

  it.each([
    ['?page=0', 'page'],
    ['?page=-2', 'page'],
    ['?page=1.5', 'page'],
    ['?pageSize=0', 'pageSize'],
    ['?pageSize=101', 'pageSize'],
    ['?pageSize=nope', 'pageSize'],
  ])('rejects invalid pagination %s with a 422 field error', async (query, field) => {
    const response = await getBenchmarks(query);
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields[field]).toBeTruthy();
  });

  it('rejects an unknown status value with 422', async () => {
    const response = await getBenchmarks('?status=exploded');
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/benchmarks/:id full snapshot', () => {
  it('returns the complete snapshot including response text and results', async () => {
    const response = await getBenchmark(createdIds[0] as string);
    expect(response.status).toBe(200);
    const body = (await response.json()) as BenchmarkResource;

    expect(body.id).toBe(createdIds[0]);
    expect(body.prompt).toBe('Short prompt for history');
    expect(body.results).toHaveLength(2);
    for (const result of body.results) {
      expect(result.status).toBe('failed');
      expect(result.responseText).toBeNull();
    }
  });

  it('returns the standard 404 envelope for an unknown benchmark', async () => {
    const response = await getBenchmark('11111111-1111-4111-8111-111111111111');
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
  });
});
