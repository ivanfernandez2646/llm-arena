import { describe, expect, it } from 'vitest';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

describe('history pages', () => {
  it('renders the history list page shell with the navigation link', async () => {
    const response = await fetch(`${arenaBaseUrl()}/history`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>History<\/h1>/);
    expect(html).toContain('Every comparison you have run');
    expect(html).toContain('href="/history"');
    expect(html).toContain('history-status-filter');
    expect(html).toContain('Loading history…');
  });

  it('renders the detail page shell passing the requested benchmark id to the island', async () => {
    const benchmarkId = '22222222-2222-4222-8222-222222222222';
    const response = await fetch(`${arenaBaseUrl()}/history/${benchmarkId}`);
    expect(response.status).toBe(200);

    const html = await response.text();
    expect(html).toContain(benchmarkId);
    expect(html).toContain('href="/history"');
    expect(html).toContain('Loading history…');
  });

  it('never exposes the database path in the history pages', async () => {
    for (const path of ['/history', '/history/22222222-2222-4222-8222-222222222222']) {
      const html = await (await fetch(`${arenaBaseUrl()}${path}`)).text();
      expect(html).not.toContain(testDatabasePath());
    }
  });
});
