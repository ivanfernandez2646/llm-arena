import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

describe('not-found page', () => {
  it('renders the 404 page with status 404 for an unknown route', async () => {
    const response = await fetch(`${arenaBaseUrl()}/does-not-exist`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toContain('Page not found');
    expect(html).toContain('The page you requested does not exist or has not been built yet.');
    expect(html).toContain('Back to the composer');
    expect(html).toContain('href="/"');
  });
});
