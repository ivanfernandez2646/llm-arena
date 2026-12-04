import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

describe('analytics page', () => {
  it('renders the per-model aggregates table with its filters', async () => {
    const response = await fetch(`${arenaBaseUrl()}/analytics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>Analytics<\/h1>/);
    expect(html).toContain('Attempts');
    expect(html).toContain('Success rate');
    expect(html).toContain('All providers');
    expect(html).toContain('TTFT p50');
  });
});
