import { describe, expect, it } from "vitest";
import { arenaBaseUrl } from "../support/testServer";

describe('temporary status page', () => {
  it('returns 200 with valid HTML and exactly one h1', async () => {
    const response = await fetch(`${arenaBaseUrl()}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toMatch(/<html lang="en"/);
    const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
    expect(h1Count).toBe(1);
    expect(html).toMatch(/<h1[^>]*>LLM Arena temporary status page<\/h1>/);
  });

  it('states that catalog, benchmarks and analytics are not available yet', async () => {
    const response = await fetch(`${arenaBaseUrl()}/`);
    const html = await response.text();
    expect(html).toContain('Catalog, benchmarks and analytics are not available yet');
  });

  it('shows the system panel with explicit placeholder values, never a fake ok or zero', async () => {
    const response = await fetch(`${arenaBaseUrl()}/`);
    const html = await response.text();
    expect(html).toContain('Application version');
    expect(html).toContain('Database status');
    expect(html).toContain('Migration status');
    expect(html).toContain('Active provider count');
    expect(html).toContain('not connected yet');
    expect(html).toContain('not checked yet');
    expect(html).toContain('unknown yet');
  });

  it('is keyboard operable with a skip link', async () => {
    const response = await fetch(`${arenaBaseUrl()}/`);
    const html = await response.text();
    expect(html).toContain('Skip to main content');
    expect(html).toContain('href="/"'  );
  });
});
