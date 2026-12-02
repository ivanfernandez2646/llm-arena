import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { arenaBaseUrl, testDatabasePath } from '../support/testServer';

function fetchHome(): Promise<Response> {
  return fetch(`${arenaBaseUrl()}/`);
}

describe('temporary status page', () => {
  it('returns 200 with valid HTML and exactly one h1', async () => {
    const response = await fetchHome();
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
    const response = await fetchHome();
    const html = await response.text();
    expect(html).toContain('Catalog, benchmarks and analytics are not available yet');
  });

  it('renders the application version, database status, migration status and provider count', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('Application version');
    expect(html).toContain('0.1.0');
    expect(html).toContain('connected');
    expect(html).toContain('up to date');
    expect(html).toContain('Active provider count');
  });

  it('never exposes the database path in the page', async () => {
    const html = await (await fetchHome()).text();
    expect(html).not.toContain(testDatabasePath());
  });

  it('is keyboard operable with a skip link', async () => {
    const html = await (await fetchHome()).text();
    expect(html).toContain('Skip to main content');
    expect(html).toContain('href="/"');
  });

  it('fails safely with generic placeholders when the repository rejects, without leaking the database path', async () => {
    // Drop the table through a second connection; WAL allows concurrent readers and the
    // application connection never touches the schema itself.
    const connection = new Database(testDatabasePath());
    // model_prices and models reference their parents with ON DELETE RESTRICT, so
    // children are dropped first.
    connection.exec('DROP TABLE model_prices');
    connection.exec('DROP TABLE models');
    connection.exec('DROP TABLE providers');
    connection.close();

    const html = await (await fetchHome()).text();
    expect(html).toContain('unknown yet');
    expect(html).not.toContain(testDatabasePath());
    expect(html).not.toMatch(/stack|SQLITE_|SELECT/i);
  });
});
