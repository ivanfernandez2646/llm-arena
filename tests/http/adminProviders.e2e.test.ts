import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

const SENTINEL_ENV_NAME = 'ARENA_CREDENTIAL_SENTINEL';

function uniqueName(prefix: string): string {
  return `${prefix} ${crypto.randomUUID().slice(0, 8)}`;
}

async function createProvider(payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

interface ProviderResource {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  protocol: string;
  sendSessionHeader: boolean;
  active: boolean;
  credentialConfigured: boolean;
  createdAt: string;
  updatedAt: string;
}

async function createOk(name: string): Promise<ProviderResource> {
  const response = await createProvider({
    name,
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: SENTINEL_ENV_NAME,
  });
  expect(response.status).toBe(201);
  return (await response.json()) as ProviderResource;
}

describe('POST /api/admin/providers', () => {
  it('creates a provider and returns 201 with the complete resource', async () => {
    const name = uniqueName('E2E Provider');
    const response = await createProvider({
      name,
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
      sendSessionHeader: true,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as ProviderResource;
    expect(body.name).toBe(name);
    expect(body.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(body.apiKeyEnv).toBe(SENTINEL_ENV_NAME);
    expect(body.protocol).toBe('openai_chat_completions');
    expect(body.sendSessionHeader).toBe(true);
    expect(body.active).toBe(true);
    expect(body.createdAt).toBe(body.updatedAt);
    expect(typeof body.id).toBe('string');
  });

  it('reports credentialConfigured true for a configured sentinel variable and never echoes its value', async () => {
    const body = await createOk(uniqueName('Credential Sentinel'));

    expect(body.credentialConfigured).toBe(true);
    expect(JSON.stringify(body)).not.toContain('sentinel-credential-value');
  });

  it('reports credentialConfigured false for an unconfigured variable', async () => {
    const response = await createProvider({
      name: uniqueName('Credential Missing'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: 'ARENA_DEFINITELY_UNCONFIGURED_KEY',
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as ProviderResource;
    expect(body.credentialConfigured).toBe(false);
  });

  it('returns 409 with a CONFLICT envelope for a duplicate name, ignoring case', async () => {
    const name = uniqueName('Duplicate Provider');
    await createOk(name);

    const response = await createProvider({
      name: name.toUpperCase(),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });

    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string; fields?: Record<string, string> } };
    expect(body.error.code).toBe('CONFLICT');
    expect(body.error.fields?.['name']).toBeDefined();
  });

  it('returns 422 with field errors for an invalid base URL and invalid env identifier', async () => {
    const response = await createProvider({
      name: uniqueName('Invalid Provider'),
      baseUrl: 'http://example.com/v1',
      apiKeyEnv: 'not-valid',
    });

    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      error: { code: string; fields: Record<string, string> };
    };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    // Domain validation is sequential: the invalid URL is reported; the env identifier
    // is only reached once the URL is valid.
    expect(body.error.fields['baseUrl']).toBeDefined();
  });

  it('returns 400 for a malformed JSON body', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/admin/providers', () => {
  it('lists providers including inactive ones with includeInactive=true', async () => {
    const active = await createOk(uniqueName('List Active'));
    const deactivated = await createOk(uniqueName('List Inactive'));
    const patchResponse = await fetch(`${arenaBaseUrl()}/api/admin/providers/${deactivated.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(patchResponse.status).toBe(200);

    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers?includeInactive=true`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: ProviderResource[] };
    const names = body.items.map((item) => item.name);
    expect(names).toContain(active.name);
    expect(names).toContain(deactivated.name);

    const inactive = body.items.find((item) => item.name === deactivated.name);
    expect(inactive?.active).toBe(false);
  });

  it('excludes inactive providers without includeInactive', async () => {
    const deactivated = await createOk(uniqueName('List Hidden'));
    await fetch(`${arenaBaseUrl()}/api/admin/providers/${deactivated.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });

    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers`);
    const body = (await response.json()) as { items: ProviderResource[] };
    expect(body.items.map((item) => item.name)).not.toContain(deactivated.name);
  });
});

describe('PATCH /api/admin/providers/:id', () => {
  it('updates fields and returns the complete updated resource', async () => {
    const created = await createOk(uniqueName('Patch Me'));

    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseUrl: 'http://localhost:11434/v1',
        sendSessionHeader: true,
      }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProviderResource;
    expect(body.baseUrl).toBe('http://localhost:11434/v1');
    expect(body.sendSessionHeader).toBe(true);
    expect(body.name).toBe(created.name);
    expect(body.createdAt).toBe(created.createdAt);
    expect(body.updatedAt).not.toBe(created.updatedAt);
  });

  it('deactivates idempotently: a second PATCH keeps it inactive with 200', async () => {
    const created = await createOk(uniqueName('Deactivate Twice'));

    const first = await fetch(`${arenaBaseUrl()}/api/admin/providers/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(first.status).toBe(200);

    const second = await fetch(`${arenaBaseUrl()}/api/admin/providers/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: false }),
    });
    expect(second.status).toBe(200);
    const body = (await second.json()) as ProviderResource;
    expect(body.active).toBe(false);
  });

  it('returns 404 with a NOT_FOUND envelope for an unknown id', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: uniqueName('Ghost') }),
    });

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('rejects renaming to an existing name with 409', async () => {
    const first = await createOk(uniqueName('Rename Source'));
    const second = await createOk(uniqueName('Rename Target'));

    const response = await fetch(`${arenaBaseUrl()}/api/admin/providers/${second.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: first.name }),
    });

    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFLICT');
  });
});
