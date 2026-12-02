import type { APIRoute } from 'astro';
import { z } from 'zod';
import { ModelAlreadyExists } from '../../../../contexts/arena/catalog/domain/ModelAlreadyExists';
import { ProviderNotFound } from '../../../../contexts/arena/catalog/domain/ProviderNotFound';
import { getContainer } from '../../../../composition/container';
import {
  domainErrorResponse,
  errorResponse,
  jsonParseError,
  zodFieldErrors,
  type FieldErrors,
} from '../providers/errorResponse';
import { toModelResource } from './modelResource';

const createModelSchema = z.strictObject({
  providerId: z.string().min(1, 'providerId is required'),
  displayName: z.string().trim().min(1, 'displayName is required'),
  externalModelId: z.string().trim().min(1, 'externalModelId is required'),
});

export const GET: APIRoute = async ({ url }) => {
  try {
    const container = await getContainer();
    const providerId = url.searchParams.get('providerId');
    const includeInactive = url.searchParams.get('includeInactive') === 'true';
    const models = await container.modelSearcher.execute({
      providerId: providerId ?? undefined,
      includeInactive,
    });
    const items = models.map(toModelResource);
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

  const parsed = createModelSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid model input', fields);
  }

  try {
    const container = await getContainer();
    const model = await container.modelCreator.execute(parsed.data);
    const resource = toModelResource(model);
    return new Response(JSON.stringify(resource), {
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof ModelAlreadyExists) {
      return errorResponse(409, 'CONFLICT', error.message, { externalModelId: error.message });
    }
    if (error instanceof ProviderNotFound) {
      return errorResponse(422, 'VALIDATION_ERROR', error.message, {
        providerId: error.message,
      });
    }
    return domainErrorResponse(error);
  }
};
