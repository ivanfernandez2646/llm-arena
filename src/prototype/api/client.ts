import type { CatalogItem } from '../../contexts/arena/catalog/application/find/CatalogFinder';
import type { BenchmarkResource } from '../../pages/api/benchmarks/benchmarkResource';

const POLL_INTERVAL_MS = 1000;

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} ${url} failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function fetchCatalogItems(): Promise<CatalogItem[]> {
  const body = await requestJson<{ items: CatalogItem[] }>('/api/catalog');
  return body.items;
}

export function createBenchmark(prompt: string, modelId: string): Promise<BenchmarkResource> {
  return requestJson<BenchmarkResource>('/api/benchmarks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, modelIds: [modelId] }),
  });
}

export function fetchBenchmark(id: string): Promise<BenchmarkResource> {
  return requestJson<BenchmarkResource>(`/api/benchmarks/${encodeURIComponent(id)}`);
}

export function pollBenchmark(
  id: string,
  onUpdate: (benchmark: BenchmarkResource) => void,
  onError: (error: unknown) => void,
) {
  async function poll() {
    try {
      const benchmark = await fetchBenchmark(id);
      onUpdate(benchmark);
      if (benchmark.status === 'running') window.setTimeout(poll, POLL_INTERVAL_MS);
    } catch (error) {
      onError(error);
    }
  }
  window.setTimeout(poll, POLL_INTERVAL_MS);
}
