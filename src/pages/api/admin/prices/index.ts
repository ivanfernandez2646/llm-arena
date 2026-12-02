import type { APIRoute } from 'astro';
import { z } from 'zod';
import { getContainer } from '../../../../composition/container';
import {
  errorResponse,
  jsonParseError,
  priceDomainErrorResponse,
  zodFieldErrors,
  type FieldErrors,
} from './errorResponse';
import { toPriceResource } from './priceResource';

const decimalRateSchema = z.string().trim().min(1, 'inputUsdPerMillion must be present');

const effectiveFromSchema = z.string().trim().min(1, 'effectiveFrom must be present');

const createPriceSchema = z.strictObject({
  modelId: z.string().min(1, 'modelId is required'),
  inputUsdPerMillion: decimalRateSchema,
  outputUsdPerMillion: decimalRateSchema,
  effectiveFrom: effectiveFromSchema,
  sourceUrl: z
    .string()
    .url('must be an absolute http(s) URL')
    .refine((value) => value.startsWith('http://') || value.startsWith('https://'), {
      message: 'must be an absolute http(s) URL',
    })
    .optional(),
  note: z.string().trim().max(500, 'must be at most 500 characters').optional(),
});

export const GET: APIRoute = async ({ url }) => {
  const modelId = url.searchParams.get('modelId');
  if (modelId === null || modelId.trim().length === 0) {
    return errorResponse(422, 'VALIDATION_ERROR', 'modelId is required', {
      modelId: 'modelId is required',
    });
  }

  try {
    const container = await getContainer();
    const versions = await container.priceVersionsFinder.execute({ modelId });
    const items = versions.map(toPriceResource);
    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return priceDomainErrorResponse(error);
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
    return priceDomainErrorResponse(error);
  }

  const parsed = createPriceSchema.safeParse(body);
  if (!parsed.success) {
    const fields: FieldErrors = zodFieldErrors(parsed.error);
    return errorResponse(422, 'VALIDATION_ERROR', 'Invalid price input', fields);
  }

  try {
    const container = await getContainer();
    const version = await container.priceVersionCreator.execute({
      modelId: parsed.data.modelId,
      inputUsdPerMillion: parsed.data.inputUsdPerMillion,
      outputUsdPerMillion: parsed.data.outputUsdPerMillion,
      effectiveFrom: parsed.data.effectiveFrom,
      sourceUrl: parsed.data.sourceUrl ?? null,
      note: parsed.data.note ?? null,
    });
    return new Response(JSON.stringify(toPriceResource(version)), {
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return priceDomainErrorResponse(error);
  }
};
