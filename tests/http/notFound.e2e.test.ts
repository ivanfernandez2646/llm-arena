import { describe, expect, it } from "vitest";
import { arenaBaseUrl } from "../support/testServer";

describe('not-found page', () => {
  it('renders the 404 page with status 404 for an unknown route', async () => {
    const response = await fetch(`${arenaBaseUrl()}/does-not-exist`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/html');

    const html = await response.text();
    expect(html).toMatch(/<h1[^>]*>Page not found<\/h1>/);
    expect(html).toContain('href="/"');
  });
});
