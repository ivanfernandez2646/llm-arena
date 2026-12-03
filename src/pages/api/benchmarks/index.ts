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
import { toBenchmarkResource } from './benchmarkResource';

const createBenchmarkSchema = z.strictObject({
  prompt: z.string(),
  modelIds: z
    .array(z.string().min(1, 'modelIds entries must be non-empty'))
    .length(1, 'exactly one model ID is supported in this slice'),
});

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
