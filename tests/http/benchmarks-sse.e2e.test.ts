import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { arenaBaseUrl } from '../support/testServer';

interface SseFrame {
  event: string;
  data: string;
}

const json = { 'content-type': 'application/json' };
const unique = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;
const MISSING_CREDENTIAL_ENV = 'LLM_ARENA_DEFINITELY_UNCONFIGURED_SSE_KEY';

interface CreatedProvider {
  id: string;
  apiKeyEnv: string;
}

async function createProvider(payload: Record<string, unknown>): Promise<CreatedProvider> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/providers`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify(payload),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as CreatedProvider;
}

async function createModel(providerId: string, displayName: string): Promise<{ id: string }> {
  const response = await fetch(`${arenaBaseUrl()}/api/admin/models`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      providerId,
      displayName,
      externalModelId: `sse-${crypto.randomUUID().slice(0, 8)}`,
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string };
}

async function startBenchmark(modelIds: string[]): Promise<{ id: string }> {
  const response = await fetch(`${arenaBaseUrl()}/api/benchmarks`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ prompt: 'Explain streaming over SSE', modelIds }),
  });
  expect(response.status).toBe(202);
  return (await response.json()) as { id: string };
}

interface ReadOptions {
  frames?: number;
  idleMs?: number;
  signal?: AbortSignal;
}

async function readSseFrames(
  benchmarkId: string,
  options: ReadOptions = {},
): Promise<{ frames: SseFrame[]; response: Response }> {
  const response = await fetch(`${arenaBaseUrl()}/api/benchmarks/${benchmarkId}/events`, {
    headers: { accept: 'text/event-stream' },
    signal: options.signal,
  });
  if (response.status !== 200) {
    return { frames: [], response };
  }
  const reader = response.body?.getReader();
  if (reader === undefined) {
    throw new Error('the SSE response carries no readable body');
  }
  const decoder = new TextDecoder();
  const frames: SseFrame[] = [];
  let buffer = '';
  const idleDeadline = Date.now() + (options.idleMs ?? 3000);
  const targetFrames = options.frames ?? Number.POSITIVE_INFINITY;

  for (;;) {
    const done = await Promise.race([
      (async () => {
        let chunk: { done: boolean; value?: Uint8Array };
        try {
          chunk = await reader.read();
        } catch {
          return true;
        }
        if (chunk.done) {
          return true;
        }
        buffer += decoder.decode(chunk.value, { stream: true });
        let separator = buffer.indexOf('\n\n');
        while (separator !== -1) {
          const frameChunk = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          const event = frameChunk
            .split('\n')
            .find((line) => line.startsWith('event: '))
            ?.slice('event: '.length);
          const data = frameChunk
            .split('\n')
            .filter((line) => line.startsWith('data: '))
            .map((line) => line.slice('data: '.length))
            .join('\n');
          if (event !== undefined) {
            frames.push({ event, data });
          }
          separator = buffer.indexOf('\n\n');
        }
        return frames.length >= targetFrames;
      })(),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), Math.max(0, idleDeadline - Date.now()))),
    ]);
    if (done || frames.length >= targetFrames || Date.now() > idleDeadline) {
      reader.cancel().catch(() => undefined);
      break;
    }
  }
  return { frames, response };
}

describe('GET /api/benchmarks/:id/events', () => {
  it('streams snapshot first, live revisions, completion and then closes cleanly', async () => {
    // A stalled provider keeps the attempt alive while the stream connects; closing
    // it later makes the attempt complete under observation.
    const stalled = createServer(() => undefined);
    await new Promise<void>((resolve) => stalled.listen(0, '127.0.0.1', () => resolve()));
    try {
      const port = (stalled.address() as AddressInfo).port;
      const provider = await createProvider({
        name: unique('SSE Provider'),
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKeyEnv: 'ARENA_CREDENTIAL_SENTINEL',
      });
      const model = await createModel(provider.id, 'SSE Model');
      const benchmark = await startBenchmark([model.id]);

      // Read until the stream closes on its own after the observed completion: the
      // stalled provider is released mid-read so the attempt fails while subscribed.
      const reading = readSseFrames(benchmark.id, { idleMs: 8000 });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
      const { frames, response } = await reading;

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(response.headers.get('cache-control')).toContain('no-cache');

      const events = frames.map((frame) => frame.event);
      expect(events[0]).toBe('benchmark.snapshot');
      const snapshot = JSON.parse(frames[0]?.data ?? '{}') as {
        id: string;
        status: string;
        results: { status: string; revision: number }[];
      };
      expect(snapshot.id).toBe(benchmark.id);
      expect(snapshot.results).toHaveLength(1);
      expect(['pending', 'running', 'streaming']).toContain(snapshot.results[0]?.status);

      expect(events).toContain('result.updated');
      const revisions = frames
        .filter((frame) => frame.event === 'result.updated')
        .map((frame) => (JSON.parse(frame.data) as { revision: number }).revision);
      expect([...revisions].sort((a, b) => a - b)).toEqual(revisions);

      expect(events).toContain('benchmark.completed');
      expect(events.indexOf('benchmark.completed')).toBe(events.length - 1);
      const completed = JSON.parse(
        frames.find((frame) => frame.event === 'benchmark.completed')?.data ?? '{}',
      ) as { status: string; revision: number };
      expect(completed.status).toBe('failed');
      expect(completed.revision).toBeGreaterThanOrEqual(1);

      const serialized = JSON.stringify(frames);
      expect(serialized).not.toContain('sentinel-credential-value');
      expect(serialized).not.toContain('Bearer');
      expect(serialized).not.toContain(MISSING_CREDENTIAL_ENV);
    } finally {
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
    }
  }, 30000);

  it('sends heartbeats that carry no domain data', async () => {
    // A stalled provider keeps the attempt running so heartbeats are deterministic.
    const stalled = createServer(() => undefined);
    await new Promise<void>((resolve) => stalled.listen(0, '127.0.0.1', () => resolve()));
    try {
      const port = (stalled.address() as AddressInfo).port;
      const provider = await createProvider({
        name: unique('SSE Heartbeat'),
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKeyEnv: 'ARENA_CREDENTIAL_SENTINEL',
      });
      const model = await createModel(provider.id, 'SSE Heartbeat Model');
      const benchmark = await startBenchmark([model.id]);

      const { frames } = await readSseFrames(benchmark.id, { frames: 3, idleMs: 3000 });
      const heartbeats = frames.filter((frame) => frame.event === 'heartbeat');
      expect(heartbeats.length).toBeGreaterThanOrEqual(2);
      for (const heartbeat of heartbeats) {
        expect(heartbeat.data).toBe('{}');
      }
    } finally {
      stalled.closeAllConnections();
      await new Promise<void>((resolve) => stalled.close(() => resolve()));
    }
  }, 15000);

  it('gives a reconnecting client a fresh authoritative snapshot', async () => {
    const provider = await createProvider({
      name: unique('SSE Reconnect'),
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKeyEnv: MISSING_CREDENTIAL_ENV,
    });
    const model = await createModel(provider.id, 'SSE Reconnect Model');
    const benchmark = await startBenchmark([model.id]);
    await readSseFrames(benchmark.id, { idleMs: 4000 });

    const { frames, response } = await readSseFrames(benchmark.id, { frames: 1, idleMs: 2000 });
    expect(response.status).toBe(200);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.event).toBe('benchmark.snapshot');
    const snapshot = JSON.parse(frames[0]?.data ?? '{}') as { status: string };
    expect(snapshot.status).toBe('failed');
  }, 15000);

  it('returns the standard 404 envelope for an unknown benchmark before streaming', async () => {
    const response = await fetch(
      `${arenaBaseUrl()}/api/benchmarks/11111111-1111-4111-8111-111111111111/events`,
    );
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string; requestId: string } };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
    expect(response.headers.get('content-type')).toContain('application/json');
  });

  it('keeps provider attempts running when the browser disconnects mid-stream', async () => {
    const provider = await createProvider({
      name: unique('SSE Disconnect'),
      baseUrl: 'http://127.0.0.1:1/v1',
      apiKeyEnv: 'ARENA_CREDENTIAL_SENTINEL',
    });
    const model = await createModel(provider.id, 'SSE Disconnect Model');
    const benchmark = await startBenchmark([model.id]);

    const abort = new AbortController();
    await readSseFrames(benchmark.id, { frames: 1, idleMs: 1500, signal: abort.signal });
    abort.abort();

    await new Promise((resolve) => setTimeout(resolve, 500));

    const persisted = await fetch(`${arenaBaseUrl()}/api/benchmarks/${benchmark.id}`);
    const body = (await persisted.json()) as { status: string };
    expect(body.status).toBe('failed');
  }, 15000);
});
