import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

interface PriceResource {
  id: string;
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl: string | null;
  note: string | null;
  createdAt: string;
}

interface ModelResource {
  id: string;
  displayName: string;
  externalModelId: string;
}

async function createProvider(name: string): Promise<{ id: string }> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name,
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: 'ARENA_E2E_UNCONFIGURED_KEY',
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string };
}

async function createModel(providerId: string, externalModelId: string): Promise<ModelResource> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      providerId,
      displayName: `Price model ${externalModelId}`,
      externalModelId,
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ModelResource;
}

function postPrice(payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/prices`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

describe('POST /api/admin/prices', () => {
  it('creates a price version and returns 201 with the complete resource', async () => {
    const provider = await createProvider(`E2E Price Host ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-model');

    const response = await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '1.50',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00+01:00',
      sourceUrl: 'https://example.com/pricing',
      note: 'Initial operator price',
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as PriceResource;
    expect(body.modelId).toBe(model.id);
    expect(body.inputUsdPerMillion).toBe('1.5');
    expect(body.outputUsdPerMillion).toBe('2');
    expect(body.effectiveFrom).toBe('2026-12-01T09:00:00.000Z');
    expect(body.sourceUrl).toBe('https://example.com/pricing');
    expect(body.note).toBe('Initial operator price');
    expect(typeof body.id).toBe('string');
    expect(typeof body.createdAt).toBe('string');
  });

  it('returns 400 for a syntactically invalid decimal rate', async () => {
    const provider = await createProvider(`E2E Rate ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-bad-rate');
    const response = await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '1e-6',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { code: string; message: string; fields?: Record<string, string> };
    };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields?.['rate']).toBeDefined();
  });

  it('returns 422 with field messages for a missing rate', async () => {
    const provider = await createProvider(`E2E Missing ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-missing-rate');
    const response = await postPrice({
      modelId: model.id,
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });

    expect([400, 422]).toContain(response.status);
    const body = (await response.json()) as { error: { fields?: Record<string, string> } };
    expect(body.error.fields?.['inputUsdPerMillion']).toBeDefined();
  });

  it('returns 400 for an instant without an explicit timezone', async () => {
    const provider = await createProvider(`E2E Tz ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-no-tz');
    const response = await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { fields?: Record<string, string> };
    };
    expect(body.error.fields?.['effectiveFrom']).toBeDefined();
  });

  it('returns 404 for an unknown modelId', async () => {
    const response = await postPrice({
      modelId: crypto.randomUUID(),
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 400 for a malformed JSON body', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/prices`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/admin/prices?modelId=', () => {
  it('requires modelId', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/prices`);

    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { fields?: Record<string, string> } };
    expect(body.error.fields?.['modelId']).toBeDefined();
  });

  it('returns versions for one model newest effective_from first', async () => {
    const provider = await createProvider(`E2E List ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-list');
    await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '1',
      effectiveFrom: '2026-01-01T00:00:00.000Z',
    });
    await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '5',
      outputUsdPerMillion: '5',
      effectiveFrom: '2026-06-01T00:00:00.000Z',
    });

    const response = await fetch(
      `${arenaBaseUrl()}/api/admin/prices?modelId=${model.id}`,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: PriceResource[] };
    expect(body.items).toHaveLength(2);
    expect(body.items[0]!.effectiveFrom).toBe('2026-06-01T00:00:00.000Z');
    expect(body.items[1]!.effectiveFrom).toBe('2026-01-01T00:00:00.000Z');
  });

  it('returns an empty list for a model without prices', async () => {
    const provider = await createProvider(`E2E Empty ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-empty');
    const response = await fetch(`${arenaBaseUrl()}/api/admin/prices?modelId=${model.id}`);
    expect(response.status).toBe(200);
    expect(((await response.json()) as { items: unknown[] }).items).toEqual([]);
  });
});

describe('GET /api/catalog with real hasApplicablePrice', () => {
  it('flips hasApplicablePrice when a version becomes effective', async () => {
    const provider = await createProvider(`E2E Catalog ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-catalog');

    const before = await fetch(`${arenaBaseUrl()}/api/catalog`);
    const beforeBody = (await before.json()) as {
      items: Array<{ id: string; hasApplicablePrice: boolean }>;
    };
    const beforeItem = beforeBody.items.find((item) => item.id === model.id);
    expect(beforeItem).toBeDefined();
    expect(beforeItem?.hasApplicablePrice).toBe(false);

    const createResponse = await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '3',
      outputUsdPerMillion: '4',
      effectiveFrom: '2020-01-01T00:00:00.000Z',
    });
    expect(createResponse.status).toBe(201);

    const after = await fetch(`${arenaBaseUrl()}/api/catalog`);
    const afterBody = (await after.json()) as {
      items: Array<{ id: string; hasApplicablePrice: boolean }>;
    };
    expect(afterBody.items.find((item) => item.id === model.id)?.hasApplicablePrice).toBe(
      true,
    );
  });
});

describe('credential hygiene (spec 002 §6)', () => {
  it('exposes no environment value in any price response', async () => {
    const provider = await createProvider(`E2E Hygiene ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createModel(provider.id, 'price-e2e-hygiene');
    const create = await postPrice({
      modelId: model.id,
      inputUsdPerMillion: '1',
      outputUsdPerMillion: '2',
      effectiveFrom: '2026-12-01T10:00:00.000Z',
    });
    const list = await fetch(`${arenaBaseUrl()}/api/admin/prices?modelId=${model.id}`);

    const bodies: unknown[] = [await create.json(), await list.json()];
    for (const body of bodies) {
      expect(JSON.stringify(body)).not.toContain('sentinel-credential-value');
      expect(JSON.stringify(body)).not.toContain('ARENA_E2E_UNCONFIGURED_KEY');
    }
  });
});
