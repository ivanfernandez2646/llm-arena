import { describe, expect, it } from 'vitest';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

function fetchHome(): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/`);
}

describe('benchmark composer page', () => {
  it('returns 200 with valid HTML and exactly one h1', async () => {
    const response = await fetchHome();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toMatch(/<html lang="en"/);
    const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
    expect(h1Count).toBe(1);
    expect(html).toMatch(/<h1[^>]*>Benchmark composer<\/h1>/);
  });

  it('renders the composer form and live comparison regions with their accessible labels', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('>Prompt</label>');
    expect(html).toContain('composer-prompt');
    expect(html).toContain('Run comparison');
    expect(html).toContain('>Live comparison</h2>');
    expect(html).toContain('No comparison yet');
    // The island server-renders before the catalog fetch resolves, so the picker shows its empty state.
    expect(html).toContain('No active models. Enable a provider and model in Admin.');
  });

  it('keeps the shared navigation and skip link in place', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('Skip to content');
    expect(html).toContain('href="/history"');
    expect(html).toContain('href="/analytics"');
    expect(html).toContain('href="/admin"');
  });

  it('never exposes the database path in the page', async () => {
    const html = await (await fetchHome()).text();
    expect(html).not.toContain(testDatabasePath());
  });
});
