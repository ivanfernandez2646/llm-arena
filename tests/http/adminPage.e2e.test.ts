import { describe, expect, it } from 'vitest';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

describe('admin page', () => {
  it('renders the three administration sections within the shared shell', async () => {
    const response = await fetch(`${arenaBaseUrl()}/admin`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>Administration<\/h1>/);
    expect(html).toContain('id="providers-heading"');
    expect(html).toContain('id="models-heading"');
    expect(html).toContain('id="prices-heading"');
    expect(html).toContain('Loading providers…');
    expect(html).toContain('href="/history"');
    expect(html).toContain('href="/analytics"');
  });

  it('never exposes the database path in the page', async () => {
    const html = await (await fetch(`${arenaBaseUrl()}/admin`)).text();
    expect(html).not.toContain(testDatabasePath());
  });
});
