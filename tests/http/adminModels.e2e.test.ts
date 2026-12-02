import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

interface ModelResource {
  id: string;
  providerId: string;
  displayName: string;
  externalModelId: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ProviderResource {
  id: string;
  name: string;
  active: boolean;
}

async function createProvider(name: string): Promise<ProviderResource> {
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
  return (await response.json()) as ProviderResource;
}

async function createModel(payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/models`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

async function createOk(providerId: string, externalModelId: string): Promise<ModelResource> {
  const response = await createModel({
    providerId,
    displayName: `Model ${externalModelId}`,
    externalModelId,
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ModelResource;
}

describe('POST /api/admin/models', () => {
  it('creates a model for an existing provider and returns 201 with the complete resource', async () => {
    const provider = await createProvider(`E2E Model Host ${crypto.randomUUID().slice(0, 8)}`);
    const response = await createModel({
      providerId: provider.id,
      displayName: 'GPT mini',
      externalModelId: 'gpt-5-mini',
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as ModelResource;
    expect(body.providerId).toBe(provider.id);
    expect(body.displayName).toBe('GPT mini');
    expect(body.externalModelId).toBe('gpt-5-mini');
    expect(body.active).toBe(true);
    expect(body.createdAt).toBe(body.updatedAt);
    expect(typeof body.id).toBe('string');
  });

  it('rejects a model for a missing provider with a validation error', async () => {
    const response = await createModel({
      providerId: crypto.randomUUID(),
      displayName: 'Orphan',
      externalModelId: 'orphan-model',
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      error: { code: string; fields?: Record<string, string> };
    };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields?.['providerId']).toBeDefined();
  });

  it('returns 409 with a CONFLICT envelope for a duplicate (providerId, externalModelId)', async () => {
    const provider = await createProvider(`E2E Duplicate ${crypto.randomUUID().slice(0, 8)}`);
    await createOk(provider.id, 'duplicate-model');

    const response = await createModel({
      providerId: provider.id,
      displayName: 'Duplicate',
      externalModelId: 'duplicate-model',
    });

    expect(response.status).toBe(409);
    const body = (await response.json()) as {
      error: { code: string; fields?: Record<string, string> };
    };
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.fields?.['externalModelId']).toBeDefined();
  });

  it('allows the same external model ID under a different provider', async () => {
    const first = await createProvider(`E2E Same A ${crypto.randomUUID().slice(0, 8)}`);
    const second = await createProvider(`E2E Same B ${crypto.randomUUID().slice(0, 8)}`);
    await createOk(first.id, 'shared-model');

    const response = await createModel({
      providerId: second.id,
      displayName: 'Shared B',
      externalModelId: 'shared-model',
    });

    expect(response.status).toBe(201);
  });

  it('returns 422 with field errors for an empty displayName or externalModelId', async () => {
    const provider = await createProvider(`E2E Empty ${crypto.randomUUID().slice(0, 8)}`);
    const response = await createModel({
      providerId: provider.id,
      displayName: '   ',
      externalModelId: 'x',
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      error: { code: string; fields: Record<string, string> };
    };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields['displayName']).toBeDefined();
  });

  it('returns 400 for a malformed JSON body', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/admin/models', () => {
  it('lists models including inactive ones with includeInactive=true and filters by providerId', async () => {
    const provider = await createProvider(`E2E List ${crypto.randomUUID().slice(0, 8)}`);
    const model = await createOk(provider.id, 'list-model');
    await fetch(`${arenaBaseUrl()}/api/admin/models/${model.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });

    const all = await fetch(`${arenaBaseUrl()}/api/admin/models?includeInactive=true`);
    expect(all.status).toBe(200);
    const allBody = (await all.json()) as { items: ModelResource[] };
    expect(allBody.items.map((item) => item.id)).toContain(model.id);

    const activeOnly = await fetch(`${arenaBaseUrl()}/api/admin/models`);
    const activeBody = (await activeOnly.json()) as { items: ModelResource[] };
    expect(activeBody.items.map((item) => item.id)).not.toContain(model.id);

    const filtered = await fetch(
      `${arenaBaseUrl()}/api/admin/models?providerId=${provider.id}&includeInactive=true`,
    );
    const filteredBody = (await filtered.json()) as { items: ModelResource[] };
    expect(filteredBody.items.map((item) => item.id)).toEqual([model.id]);
  });
});

describe('PATCH /api/admin/models/:id', () => {
  it('updates fields and returns the complete updated resource, preserving immutable ones', async () => {
    const provider = await createProvider(`E2E Patch ${crypto.randomUUID().slice(0, 8)}`);
    const created = await createOk(provider.id, 'patch-model');

    const response = await fetch(`${arenaBaseUrl()}/api/admin/models/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Renamed model' }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as ModelResource;
    expect(body.displayName).toBe('Renamed model');
    expect(body.externalModelId).toBe('patch-model');
    expect(body.providerId).toBe(provider.id);
    expect(body.createdAt).toBe(created.createdAt);
    expect(body.updatedAt).not.toBe(created.updatedAt);
  });

  it('deactivates idempotently: a second PATCH keeps it inactive with 200', async () => {
    const provider = await createProvider(`E2E Deact ${crypto.randomUUID().slice(0, 8)}`);
    const created = await createOk(provider.id, 'deact-model');

    const first = await fetch(`${arenaBaseUrl()}/api/admin/models/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(first.status).toBe(200);

    const second = await fetch(`${arenaBaseUrl()}/api/admin/models/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(second.status).toBe(200);
    const body = (await second.json()) as ModelResource;
    expect(body.active).toBe(false);
  });

  it('returns 404 with a NOT_FOUND envelope for an unknown id', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/models/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Ghost' }),
    });

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
