import type { CatalogItem } from '../../contexts/arena/catalog/application/find/CatalogFinder';
import type {
  BenchmarkListResource,
  BenchmarkResource,
} from '../../pages/api/benchmarks/benchmarkResource';

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = 'ApiRequestError';
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new ApiRequestError(`${init?.method ?? 'GET'} ${url} failed with status ${response.status}`, response.status);
  }
  return (await response.json()) as T;
}

export async function fetchCatalogItems(): Promise<CatalogItem[]> {
  const body = await requestJson<{ items: CatalogItem[] }>('/api/catalog');
  return body.items;
}

export function createBenchmark(prompt: string, modelIds: string[]): Promise<BenchmarkResource> {
  return requestJson<BenchmarkResource>('/api/benchmarks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, modelIds }),
  });
}

export function fetchBenchmark(id: string): Promise<BenchmarkResource> {
  return requestJson<BenchmarkResource>(`/api/benchmarks/${encodeURIComponent(id)}`);
}

export interface BenchmarkListParams {
  page: number;
  status: string | null;
}

export async function fetchBenchmarks(params: BenchmarkListParams): Promise<BenchmarkListResource> {
  const query = new URLSearchParams({ page: String(params.page) });
  if (params.status !== null) {
    query.set('status', params.status);
  }
  return requestJson<BenchmarkListResource>(`/api/benchmarks?${query.toString()}`);
}
