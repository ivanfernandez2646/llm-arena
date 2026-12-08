import { exec, spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

async function waitForServer(baseUrl: string, timeoutMs = 20000): Promise<void> {
  const startedAt = Date.now();
  for (;;) {
    try {
      // Any HTTP response proves the server is accepting connections.
      const response = await fetch(`${baseUrl}/`);
      if (response.ok) {
        return;
      }
    } catch {
      // Server not ready yet.
    }
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Test server did not become reachable within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export async function setup(): Promise<() => Promise<void>> {
  await execAsync('npx astro build');

  const dataDirectory = await mkdtemp(path.join(tmpdir(), 'llm-arena-e2e-'));
  const databasePath = path.join(dataDirectory, 'llm-arena.sqlite');
  const serverEnv = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: '45123',
    DATABASE_PATH: databasePath,
    // Short heartbeat so SSE tests can observe keepalives quickly.
    SSE_HEARTBEAT_MS: '300',
    // Sentinel credential for credentialConfigured assertions; its value is never echoed by tests.
    ARENA_CREDENTIAL_SENTINEL: 'sentinel-credential-value',
  };

  // The test server starts with a migrated database, as the container entrypoint does.
  await execAsync('npx kysely migrate:latest', { env: serverEnv });

  const child = spawn('node', ['./dist/server/entry.mjs'], {
    env: serverEnv,
    stdio: 'inherit',
  });

  const baseUrl = 'http://127.0.0.1:45123';
  await waitForServer(baseUrl);

  // Shared with tests through the environment (workers inherit it after global setup).
  process.env.ARENA_TEST_BASE_URL = baseUrl;
  process.env.ARENA_TEST_DATABASE_PATH = databasePath;

  return async () => {
    child.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      child.on('exit', () => resolve());
      setTimeout(resolve, 2000);
    });
  };
}
