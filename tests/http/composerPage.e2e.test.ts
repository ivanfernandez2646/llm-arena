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

  it('renders the composer and results islands with their accessible labels', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('New benchmark');
    expect(html).toContain('>Prompt</label>');
    expect(html).toContain('composer-prompt');
    expect(html).toContain('Start benchmark');
    expect(html).toContain('>Results</h2>');
    expect(html).toContain('Start a benchmark above');
    // The model picker renders its loading state during SSR; the fieldset appears on hydration.
    expect(html).toContain('Loading models…');
  });

  it('keeps the navigation, skip link and footer in place', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('Skip to main content');
    expect(html).toContain('href="/history"');
    expect(html).toContain('href="/analytics"');
    expect(html).toContain('href="/admin"');
    expect(html).toContain('History and analytics arrive in later slices');
  });

  it('never exposes the database path in the page', async () => {
    const html = await (await fetchHome()).text();
    expect(html).not.toContain(testDatabasePath());
  });
});
