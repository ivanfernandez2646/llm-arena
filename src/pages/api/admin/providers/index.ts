import type { APIRoute } from 'astro';
import { z } from 'zod';
import { ProviderNameAlreadyExists } from '../../../../contexts/arena/catalog/domain/ProviderNameAlreadyExists';
import { getContainer } from '../../../../composition/container';
import {
  domainErrorResponse,
  errorResponse,
  jsonParseError,
  zodFieldErrors,
  type FieldErrors,
} from './errorResponse';
import { toProviderResource } from './providerResource';

const createProviderSchema = z.strictObject({
  name: z.string().min(1, 'name is required'),
  baseUrl: z.string().min(1, 'baseUrl is required'),
  apiKeyEnv: z.string().min(1, 'apiKeyEnv is required'),
  sendSessionHeader: z.boolean().default(false),
});

export const GET: APIRoute = async ({ url }) => {
  try {
    const container = await getContainer();
    const includeInactive = url.searchParams.get('includeInactive') === 'true';
    const providers = await container.providerSearcher.execute(includeInactive);
    const items = providers.map((provider) =>
      toProviderResource(provider, container.credentialConfigured),
    );
    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return domainErrorResponse(error);
  }
};

export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    const malformed = jsonParseError(error);
    if (malformed !== null) {
      return malformed;
    }
    return domainErrorResponse(error);
  }

  const parsed = createProviderSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid provider input', fields);
  }

  try {
    const container = await getContainer();
    const provider = await container.providerCreator.execute(parsed.data);
    const resource = toProviderResource(provider, container.credentialConfigured);
    return new Response(JSON.stringify(resource), {
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof ProviderNameAlreadyExists) {
      return errorResponse(409, 'CONFLICT', error.message, { name: error.message });
    }
    return domainErrorResponse(error);
  }
};
