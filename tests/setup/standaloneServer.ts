import { exec, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

async function waitForServer(baseUrl: string, timeoutMs = 15000): Promise<void> {
  const startedAt = Date.now();
  for (;;) {
    try {
      // Any HTTP response proves the server is accepting connections; Phase 1 has no health route yet.
      await fetch(`${baseUrl}/`);
      return;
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

  // Phase 1 has no port registry helper yet; pick a high port and fail loudly if taken.
  const port = 45123;
  const host = '127.0.0.1';
  const child = spawn('node', ['./dist/server/entry.mjs'], {
    env: { ...process.env, HOST: host, PORT: String(port) },
    stdio: 'inherit',
  });

  const baseUrl = `http://${host}:${port}`;
  await waitForServer(baseUrl);

  process.env.ARENA_TEST_BASE_URL = baseUrl;

  return async () => {
    child.kill('SIGTERM');
    await new Promise<void>((resolve) => {
      child.on('exit', () => resolve());
      setTimeout(resolve, 2000);
    });
  };
}
