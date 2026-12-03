import type { APIRoute } from 'astro';
import { getContainer } from '../../../composition/container';
import { benchmarkDomainErrorResponse, errorResponse } from './errorResponse';
import { toBenchmarkResource } from './benchmarkResource';

export const GET: APIRoute = async ({ params }) => {
  const id = params['id'];
  if (typeof id !== 'string' || id.length === 0) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Benchmark ID is required');
  }

  try {
    const container = await getContainer();
    const benchmark = await container.benchmarkFinder.execute(id);
    return new Response(JSON.stringify(toBenchmarkResource(benchmark)), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return benchmarkDomainErrorResponse(error);
  }
};
