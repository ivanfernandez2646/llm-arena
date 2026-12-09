import { describe, expect, it } from 'vitest';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

describe('analytics page', () => {
  it('renders the real page shell with filters, aggregate table headers and the loading state', async () => {
    const response = await fetch(`${arenaBaseUrl()}/analytics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>Analytics<\/h1>/);
    expect(html).toContain('Only finished attempts are counted');

    expect(html).toContain('id="analytics-from"');
    expect(html).toContain('id="analytics-to"');
    expect(html).toContain('id="analytics-provider"');
    expect(html).toContain('id="analytics-model"');
    expect(html).toContain('All providers');
    expect(html).toContain('All models');

    expect(html).toContain('Reliability');
    expect(html).toContain('Performance');
    expect(html).toContain('Estimated cost');
    expect(html).toContain('Success rate');
    expect(html).toContain('Error rate');
    expect(html).toContain('Rate limits');
    expect(html).toContain('TTFT');
    expect(html).toContain('Tokens/s');
    expect(html).toContain('Input tokens');
    expect(html).toContain('Mean cost per success');
    expect(html).toContain('Unavailable cost');
    expect(html).toContain('Loading aggregates…');
  });

  it('never exposes the database path or provider secrets in the analytics page', async () => {
    const html = await (await fetch(`${arenaBaseUrl()}/analytics`)).text();
    expect(html).not.toContain(testDatabasePath());
    expect(html).not.toContain('sentinel-credential-value');
    expect(html).not.toContain('api_key_env');
  });
});
