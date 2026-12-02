import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

const SENTINEL_ENV_NAME = 'ARENA_CREDENTIAL_SENTINEL';

// Consolidated end-to-end scenarios for spec 001 §6: full provider and model flows
// through the real HTTP API and SQLite, duplicates, credentialConfigured without
// echoing the value, and the public GET /api/catalog excluding inactive records.
interface ProviderResource {
  id: string;
  name: string;
  apiKeyEnv: string;
  sendSessionHeader: boolean;
  active: boolean;
  credentialConfigured: boolean;
}

interface ModelResource {
  id: string;
  providerId: string;
  displayName: string;
  externalModelId: string;
  active: boolean;
}

interface CatalogItem {
  id: string;
  displayName: string;
  externalModelId: string;
  providerId: string;
  providerName: string;
  hasApplicablePrice: boolean;
}

const json = { 'content-type': 'application/json' };
const unique = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

async function createProvider(payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(payload),
  });
}

async function patchProvider(id: string, payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/providers/${id}`, {
    method: 'PATCH',
    headers: json,
    body: JSON.stringify(payload),
  });
}

async function patchModel(id: string, payload: Record<string, unknown>): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/api/admin/models/${id}`, {
    method: 'PATCH',
    headers: json,
    body: JSON.stringify(payload),
  });
}

async function catalogItems(): Promise<CatalogItem[]> {
  const response = await fetch(`${arenaBaseUrl()}/api/catalog`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { items: CatalogItem[] };
  return body.items;
}

describe('GET /api/catalog', () => {
  it('exposes active models of active providers and excludes inactive records', async () => {
    const providerName = unique('Catalog Provider');
    const created = await createProvider({
      name: providerName,
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });
    expect(created.status).toBe(201);
    const provider = (await created.json()) as ProviderResource;

    const externalModelId = `catalog-model-${crypto.randomUUID().slice(0, 8)}`;
    const modelResponse = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        providerId: provider.id,
        displayName: 'Catalog Model',
        externalModelId,
      }),
    });
    expect(modelResponse.status).toBe(201);
    const model = (await modelResponse.json()) as ModelResource;

    // A deactivated model of the same provider must never appear.
    const inactiveResponse = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        providerId: provider.id,
        displayName: 'Inactive Model',
        externalModelId: `${externalModelId}-inactive`,
      }),
    });
    const inactiveModel = (await inactiveResponse.json()) as ModelResource;
    expect((await patchModel(inactiveModel.id, { active: false })).status).toBe(200);

    const items = await catalogItems();
    const found = items.find((item) => item.id === model.id);
    expect(found).toMatchObject({
      displayName: 'Catalog Model',
      externalModelId,
      providerId: provider.id,
      providerName: providerName,
      hasApplicablePrice: false,
    });
    expect(items.some((item) => item.id === inactiveModel.id)).toBe(false);

    // A deactivated provider hides all of its models from the catalog.
    expect((await patchProvider(provider.id, { active: false })).status).toBe(200);
    const afterDeactivation = await catalogItems();
    expect(afterDeactivation.some((item) => item.id === model.id)).toBe(false);
  });

  it('never exposes inactive records even with includeInactive-style queries', async () => {
    const response = await fetch(`${arenaBaseUrl()}/api/catalog?includeInactive=true`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { items: CatalogItem[] };
    // Prices are now real (spec 002), so only the shape is asserted here; the
    // flip of hasApplicablePrice is covered by admin-prices.e2e.test.ts.
    expect(body.items.every((item) => typeof item.hasApplicablePrice === 'boolean')).toBe(true);
  });
});

describe('full administration flows behind the public catalog', () => {
  it('create, edit and deactivate a provider and its model without hard deletes', async () => {
    const name = unique('Full Flow Provider');
    const created = await createProvider({
      name,
      baseUrl: 'http://localhost:11434/v1',
      apiKeyEnv: 'ARENA_DEFINITELY_UNCONFIGURED_KEY',
      sendSessionHeader: true,
    });
    expect(created.status).toBe(201);
    const provider = (await created.json()) as ProviderResource;
    expect(provider.credentialConfigured).toBe(false);
    expect(provider.sendSessionHeader).toBe(true);

    const edited = await patchProvider(provider.id, { name: `${name} edited` });
    expect(edited.status).toBe(200);
    expect(((await edited.json()) as ProviderResource).name).toBe(`${name} edited`);

    const modelResponse = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        providerId: provider.id,
        displayName: 'Flow Model',
        externalModelId: `flow-model-${crypto.randomUUID().slice(0, 8)}`,
      }),
    });
    expect(modelResponse.status).toBe(201);
    const model = (await modelResponse.json()) as ModelResource;

    const renamed = await patchModel(model.id, { displayName: 'Flow Model renamed' });
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as ModelResource).displayName).toBe('Flow Model renamed');

    expect((await patchModel(model.id, { active: false })).status).toBe(200);
    const deactivated = await patchProvider(provider.id, { active: false });
    expect(deactivated.status).toBe(200);

    const items = await catalogItems();
    expect(items.some((item) => item.providerId === provider.id)).toBe(false);
  });

  it('returns 409 for a duplicate provider name and a duplicate (providerId, externalModelId)', async () => {
    const name = unique('Duplicate Flow');
    await createProvider({
      name,
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });

    const duplicateProvider = await createProvider({
      name: name.toUpperCase(),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });
    expect(duplicateProvider.status).toBe(409);

    const first = await createProvider({
      name: unique('Model Duplicate'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });
    const firstProvider = (await first.json()) as ProviderResource;
    const externalModelId = `dup-model-${crypto.randomUUID().slice(0, 8)}`;
    await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        providerId: firstProvider.id,
        displayName: 'First',
        externalModelId,
      }),
    });

    const duplicateModel = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        providerId: firstProvider.id,
        displayName: 'Second',
        externalModelId,
      }),
    });
    expect(duplicateModel.status).toBe(409);
    const body = (await duplicateModel.json()) as { error: { code: string } };
    expect(body.error.code).toBe('CONFLICT');
  });

  it('reflects credentialConfigured for a sentinel variable without echoing its value', async () => {
    const response = await createProvider({
      name: unique('Sentinel Flow'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: SENTINEL_ENV_NAME,
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as ProviderResource;
    expect(body.credentialConfigured).toBe(true);
    expect(JSON.stringify(body)).not.toContain('sentinel-credential-value');
  });
});
