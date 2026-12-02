import type { APIRoute } from 'astro';
import { z } from 'zod';
import { ModelAlreadyExists } from '../../../../contexts/arena/catalog/domain/ModelAlreadyExists';
import { ModelNotFound } from '../../../../contexts/arena/catalog/domain/ModelNotFound';
import { getContainer } from '../../../../composition/container';
import {
  domainErrorResponse,
  errorResponse,
  jsonParseError,
  zodFieldErrors,
  type FieldErrors,
} from '../providers/errorResponse';
import { toModelResource } from './modelResource';

const updateModelSchema = z.strictObject({
  displayName: z.string().trim().min(1).optional(),
  externalModelId: z.string().trim().min(1).optional(),
  active: z.boolean().optional(),
});

export const PATCH: APIRoute = async ({ request, params }) => {
  const id = params['id'];
  if (typeof id !== 'string' || id.length === 0) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Model ID is required');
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

  const parsed = updateModelSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid model input', fields);
  }

  try {
    const container = await getContainer();
    const model = await container.modelUpdater.execute({ id, ...parsed.data });
    const resource = toModelResource(model);
    return new Response(JSON.stringify(resource), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof ModelNotFound) {
      return errorResponse(404, 'NOT_FOUND', error.message);
    }
    if (error instanceof ModelAlreadyExists) {
      return errorResponse(409, 'CONFLICT', error.message, {
        externalModelId: error.message,
      });
    }
    return domainErrorResponse(error);
  }
};
