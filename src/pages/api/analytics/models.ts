import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getContainer } from '../../../composition/container';
import { InvalidAnalyticsDateRange } from '../../../contexts/arena/analytics/domain/InvalidAnalyticsDateRange';
import {
  errorResponse,
  internalErrorResponse,
  zodFieldErrors,
  type FieldErrors,
} from '../admin/providers/errorResponse';
import { toAnalyticsModelsResource } from './modelsResource';

export const prerender = false;

const utcInstantSchema = z
  .string()
  .refine(isUtcIsoInstant, 'must be a UTC ISO 8601 instant, for example 2026-12-01T00:00:00.000Z');

const modelsQuerySchema = z.strictObject({
  from: utcInstantSchema.optional(),
  to: utcInstantSchema.optional(),
  providerId: z.string().min(1, 'providerId must be non-empty').optional(),
  modelId: z.string().min(1, 'modelId must be non-empty').optional(),
});

function isUtcIsoInstant(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const parsed = modelsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid analytics query', fields);
  }

  try {
    const container = await getContainer();
    const result = await container.modelAggregatesSearcher.execute({
      from: parsed.data.from ?? null,
      to: parsed.data.to ?? null,
      providerId: parsed.data.providerId ?? null,
      modelId: parsed.data.modelId ?? null,
    });
    return new Response(JSON.stringify(toAnalyticsModelsResource(result)), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return analyticsDomainErrorResponse(error);
  }
};

function analyticsDomainErrorResponse(error: unknown): Response {
  if (error instanceof InvalidAnalyticsDateRange) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { from: error.message, to: error.message });
  }
  return internalErrorResponse(error);
}
