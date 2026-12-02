import type { APIRoute } from 'astro';
import { getContainer } from '../../../composition/container';
import { domainErrorResponse } from '../admin/providers/errorResponse';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    const container = await getContainer();
    const items = await container.catalogFinder.execute();
    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    return domainErrorResponse(error);
  }
};
