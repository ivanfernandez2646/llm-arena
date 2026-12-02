import type { APIRoute } from 'astro';
import { z } from 'zod';
import { ProviderNameAlreadyExists } from '../../../../contexts/arena/catalog/domain/ProviderNameAlreadyExists';
import { ProviderNotFound } from '../../../../contexts/arena/catalog/domain/ProviderNotFound';
import { getContainer } from '../../../../composition/container';
import {
  domainErrorResponse,
  errorResponse,
  jsonParseError,
  zodFieldErrors,
  type FieldErrors,
} from './errorResponse';
import { toProviderResource } from './providerResource';

const updateProviderSchema = z.strictObject({
  name: z.string().min(1).optional(),
  baseUrl: z.string().min(1).optional(),
  apiKeyEnv: z.string().min(1).optional(),
  sendSessionHeader: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ request, params }) => {
  const id = params['id'];
  if (typeof id !== 'string' || id.length === 0) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Provider ID is required');
  }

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

  const parsed = updateProviderSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid provider input', fields);
  }

  try {
    const container = await getContainer();
    const provider = await container.providerUpdater.execute({ id, ...parsed.data });
    const resource = toProviderResource(provider, container.credentialConfigured);
    return new Response(JSON.stringify(resource), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof ProviderNotFound) {
      return errorResponse(404, 'NOT_FOUND', error.message);
    }
    if (error instanceof ProviderNameAlreadyExists) {
      return errorResponse(409, 'CONFLICT', error.message, { name: error.message });
    }
    return domainErrorResponse(error);
  }
};
