import { describe, expect, it } from 'vitest';
import { buildHistory } from '../../src/ui/data/mockHistory';
import { mockCatalog } from '../../src/ui/data/mockCatalog';
import { arenaBaseUrl } from '../support/testServer';

const knownBenchmark = buildHistory(mockCatalog).at(0);
if (!knownBenchmark) {
  throw new Error('mock history fixture is empty');
}
const knownBenchmarkId = knownBenchmark.id;

describe('history pages', () => {
  it('renders the history list page newest first', async () => {
    const response = await fetch(`${arenaBaseUrl()}/history`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>History<\/h1>/);
    expect(html).toContain('Every comparison you have run');
    expect(html).toMatch(/href="\/history\/[^"]+"/);
  });

  it('renders the detail page for a benchmark in the fixtures', async () => {
    const response = await fetch(`${arenaBaseUrl()}/history/${knownBenchmarkId}`);
    expect(response.status).toBe(200);

    const html = await response.text();
    expect(html).toContain(knownBenchmarkId);
    expect(html).toContain('Run settings');
    expect(html).toContain('All history');
    expect(html).toContain('href="/history"');
  });

  it('renders the not-found state for an unknown benchmark id', async () => {
    const response = await fetch(`${arenaBaseUrl()}/history/not-a-real-benchmark`);
    expect(response.status).toBe(200);

    const html = await response.text();
    expect(html).toContain('Benchmark not found');
    expect(html).toContain('No benchmark with the id not-a-real-benchmark');
  });
});
