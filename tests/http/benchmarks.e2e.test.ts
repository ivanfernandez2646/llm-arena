import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

interface ProviderResource {
  id: string;
  apiKeyEnv: string;
}

interface ModelResource {
  id: string;
}

interface BenchmarkResultResource {
  id: string;
  status: string;
  responseText: string | null;
  error: { category: string | null; message: string | null; httpStatus: number | null } | null;
  estimatedCost: { amount: string | null; state: string; reason: string | null };
}

interface BenchmarkResource {
  id: string;
  prompt: string;
  status: string;
  startedAt: string;
  results: BenchmarkResultResource[];
}

const json = { 'content-type': 'application/json' };
const unique = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;
const MISSING_CREDENTIAL_ENV = 'LLM_ARENA_DEFINITELY_UNCONFIGURED_E2E_KEY';

async function createProvider(payload: Record<string, unknown>): Promise<ProviderResource> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(payload),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ProviderResource;
}

async function createModel(providerId: string, displayName: string): Promise<ModelResource> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      providerId,
      displayName,
      externalModelId: `bench-${crypto.randomUUID().slice(0, 8)}`,
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ModelResource;
}

async function postBenchmark(payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/benchmarks`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(payload),
  });
}

async function getBenchmark(id: string): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/benchmarks/${id}`);
}

async function waitForTerminal(benchmarkId: string, timeoutMs = 5000): Promise<BenchmarkResource> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const response = await getBenchmark(benchmarkId);
    expect(response.status).toBe(200);
    const benchmark = (await response.json()) as BenchmarkResource;
    const statuses = benchmark.results.map((result) => result.status);
    const allTerminal =
      statuses.length > 0 && statuses.every((status) => ['succeeded', 'failed', 'timed_out'].includes(status));
    if (allTerminal) {
      return benchmark;
    }
    if (Date.now() > deadline) {
      throw new Error(`benchmark ${benchmarkId} did not reach a terminal state within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe('POST /api/benchmarks', () => {
  it('accepts one active model, returns 202 with the persisted pending snapshot and later fails safely without credentials', async () => {
    const provider = await createProvider({
      name: unique('Bench Provider'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    });
    const model = await createModel(provider.id, 'Bench Model');

    const started = await postBenchmark({ prompt: 'Explain streaming in two sentences', modelIds: [model.id] });
    expect(started.status).toBe(202);
    const created = (await started.json()) as BenchmarkResource;
    expect(created.prompt).toBe('Explain streaming in two sentences');
    expect(created.status).toBe('running');
    expect(created.results).toHaveLength(1);
    expect(created.results[0]?.status).toBe('pending');
    expect(created.startedAt).toBeTruthy();
    expect(JSON.stringify(created)).not.toContain(provider.apiKeyEnv);

    const persisted = await waitForTerminal(created.id);
    const result = persisted.results[0];
    expect(result?.status).toBe('failed');
    expect(result?.error?.category).toBe('configuration');
    expect(result?.responseText).toBeNull();

    const final = await getBenchmark(created.id);
    expect(final.status).toBe(200);
    const finalBody = (await final.json()) as BenchmarkResource;
    expect(finalBody.id).toBe(created.id);
    expect(finalBody.results[0]?.status).toBe('failed');
    expect(JSON.stringify(finalBody)).not.toContain('sentinel-credential-value');
    expect(JSON.stringify(finalBody)).not.toContain('Bearer');
  });

  it('reports the provider failure category for a configured credential against a closed local port', async () => {
    const provider = await createProvider({
      name: unique('Bench Local Port'),
      baseUrl: 'http://127.0.0.1:1/v1',
      apiKeyEnv: 'ARENA_CREDENTIAL_SENTINEL',
    });
    const model = await createModel(provider.id, 'Bench Local Model');

    const started = await postBenchmark({ prompt: 'Reach a closed port', modelIds: [model.id] });
    expect(started.status).toBe(202);
    const created = (await started.json()) as BenchmarkResource;

    const persisted = await waitForTerminal(created.id);
    expect(persisted.results[0]?.error?.category).toBe('network');
    expect(JSON.stringify(persisted)).not.toContain('sentinel-credential-value');
  });

  it('runs one prompt against several selected models at once', async () => {
    const provider = await createProvider({
      name: unique('Bench Multi'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    });
    const first = await createModel(provider.id, 'Bench Multi A');
    const second = await createModel(provider.id, 'Bench Multi B');

    const started = await postBenchmark({ prompt: 'Compare two models', modelIds: [first.id, second.id] });
    expect(started.status).toBe(202);
    const created = (await started.json()) as BenchmarkResource;
    expect(created.results).toHaveLength(2);
    expect(created.status).toBe('running');
    for (const result of created.results) {
      expect(result.status).toBe('pending');
    }

    const persisted = await waitForTerminal(created.id);
    expect(persisted.status).toBe('failed');
    for (const result of persisted.results) {
      expect(result.status).toBe('failed');
      expect(result.error?.category).toBe('configuration');
    }
  });

  it('rejects duplicate model IDs, unknown models and invalid prompts with 422 field errors', async () => {
    const provider = await createProvider({
      name: unique('Bench Validation'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    });
    const model = await createModel(provider.id, 'Validation Model');
    const unknownId = '99999999-9999-4999-8999-999999999999';

    const duplicated = await postBenchmark({ prompt: 'p', modelIds: [model.id, model.id] });
    expect(duplicated.status).toBe(422);
    expect(((await duplicated.json()) as { error: { fields: Record<string, string> } }).error.fields.modelIds).toBeTruthy();

    const withUnknown = await postBenchmark({ prompt: 'p', modelIds: [model.id, unknownId] });
    expect(withUnknown.status).toBe(422);
    expect(((await withUnknown.json()) as { error: { fields: Record<string, string> } }).error.fields.modelIds).toBeTruthy();

    const unknownModel = await postBenchmark({ prompt: 'p', modelIds: [unknownId] });
    expect(unknownModel.status).toBe(422);
    expect(
      ((await unknownModel.json()) as { error: { fields: Record<string, string> } }).error.fields.modelIds,
    ).toBeTruthy();

    const emptyPrompt = await postBenchmark({ prompt: '   ', modelIds: [model.id] });
    expect(emptyPrompt.status).toBe(422);
    expect(
      ((await emptyPrompt.json()) as { error: { fields: Record<string, string> } }).error.fields.prompt,
    ).toBeTruthy();

    const overlongPrompt = await postBenchmark({ prompt: 'x'.repeat(32001), modelIds: [model.id] });
    expect(overlongPrompt.status).toBe(422);
    expect(
      ((await overlongPrompt.json()) as { error: { fields: Record<string, string> } }).error.fields.prompt,
    ).toBeTruthy();

    const malformed = await postBenchmark({ prompt: 'p', modelIds: [] });
    expect(malformed.status).toBe(422);
  });

  it('starts benchmarks against inactive models as validation failures', async () => {
    const provider = await createProvider({
      name: unique('Bench Inactive'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    });
    const model = await createModel(provider.id, 'To Be Deactivated');
    const deactivated = await fetch(`${arenaBaseUrl()}/api/admin/models/${model.id}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ active: false }),
    });
    expect(deactivated.status).toBe(200);

    const started = await postBenchmark({ prompt: 'p', modelIds: [model.id] });
    expect(started.status).toBe(422);
  });
});

describe('GET /api/benchmarks/:id', () => {
  it('returns 404 with the error envelope for an unknown benchmark', async () => {
    const response = await getBenchmark('11111111-1111-4111-8111-111111111111');
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
  });

  it('returns 422 for a malformed benchmark ID', async () => {
    const response = await getBenchmark('not-a-uuid');
    expect(response.status).toBe(422);
  });
});
