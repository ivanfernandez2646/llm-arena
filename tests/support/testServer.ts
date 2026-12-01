export function arenaBaseUrl(): string {
  const baseUrl = process.env['ARENA_TEST_BASE_URL'];
  if (!baseUrl) {
    throw new Error('ARENA_TEST_BASE_URL is not set; the standalone test server did not start');
  }
  return baseUrl;
}
