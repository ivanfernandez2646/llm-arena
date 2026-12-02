import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['./tests/setup/standaloneServer.ts'],
    // All HTTP tests share one standalone server and database, so test files must not run in parallel.
    fileParallelism: false,
  },
});
