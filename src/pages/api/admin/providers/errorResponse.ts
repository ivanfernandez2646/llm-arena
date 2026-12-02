import { z } from 'zod';
import { InvalidArgumentError } from '../../../../contexts/arena/shared/domain/InvalidArgumentError';
import { InvalidApiKeyEnv } from '../../../../contexts/arena/catalog/domain/InvalidApiKeyEnv';
import { InvalidProviderUrl } from '../../../../contexts/arena/catalog/domain/InvalidProviderUrl';

// Error envelope from docs/api.md §2. `requestId` correlates safe server logs.
export type ErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'CONFLICT' | 'INTERNAL_ERROR';

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        ...(fields === undefined ? {} : { fields }),
        requestId: crypto.randomUUID(),
      },
    }),
    {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    },
  );
}

export function jsonParseError(error: unknown): Response | null {
  if (error instanceof SyntaxError) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Request body is not valid JSON');
  }
  return null;
}

export type FieldErrors = Record<string, string>;

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key !== '' && fields[key] === undefined) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export function domainErrorResponse(error: unknown): Response {
  if (error instanceof InvalidProviderUrl) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { baseUrl: error.message });
  }
  if (error instanceof InvalidApiKeyEnv) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { apiKeyEnv: error.message });
  }
  if (error instanceof InvalidArgumentError) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message);
  }
  return errorResponse(500, 'INTERNAL_ERROR', 'Unexpected server failure');
}
