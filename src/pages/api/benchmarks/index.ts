import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getContainer } from '../../../composition/container';
import {
  benchmarkDomainErrorResponse,
  errorResponse,
  jsonParseError,
  zodFieldErrors,
  type FieldErrors,
} from './errorResponse';
import { toBenchmarkListResource, toBenchmarkResource } from './benchmarkResource';

const createBenchmarkSchema = z.strictObject({
  prompt: z.string(),
  modelIds: z
    .array(z.string().min(1, 'modelIds entries must be non-empty'))
    .min(1, 'at least one model ID is required'),
});

const listQuerySchema = z.strictObject({
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
  status: z.string().optional(),
});

export const GET: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  const parsed = listQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid benchmark list query', fields);
  }

  try {
    const container = await getContainer();
    const listing = await container.benchmarkLister.execute({
      page: parsed.data.page ?? null,
      pageSize: parsed.data.pageSize ?? null,
      status: parsed.data.status ?? null,
    });
    return new Response(JSON.stringify(toBenchmarkListResource(listing)), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return benchmarkDomainErrorResponse(error);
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
    return benchmarkDomainErrorResponse(error);
  }

  const parsed = createBenchmarkSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid benchmark input', fields);
  }

  try {
    const container = await getContainer();
    const benchmark = await container.benchmarkStarter.execute({
      prompt: parsed.data.prompt,
      modelIds: parsed.data.modelIds,
    });
    return new Response(JSON.stringify(toBenchmarkResource(benchmark)), {
      status: 202,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return benchmarkDomainErrorResponse(error);
  }
};
