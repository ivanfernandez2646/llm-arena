import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenAiChatCompletionsGateway } from '../../../../../../../src/contexts/arena/benchmarking/infrastructure/gateway/openai/OpenAiChatCompletionsGateway';
import type { ChatCompletionsRequest, StreamResult } from '../../../../../../../src/contexts/arena/benchmarking/domain/ChatCompletionsGateway';
import type { Clock } from '../../../../../../../src/contexts/arena/shared/domain/Clock';

const SECRET_ENV = 'ARENA_GATEWAY_TEST_KEY';
const SECRET_VALUE = 'sentinel-gateway-secret';

class ScriptedClock implements Clock {
  private index = 0;

  constructor(private readonly values: number[]) {}

  nowIso(): string {
    return '2026-12-03T10:00:00.000Z';
  }

  monotonicMs(): number {
    const value = this.values[Math.min(this.index, this.values.length - 1)] ?? 0;
    this.index += 1;
    return value;
  }
}

function baseRequest(overrides: Partial<ChatCompletionsRequest> = {}): ChatCompletionsRequest {
  return {
    baseUrl: 'https://provider.example/api/v1',
    apiKeyEnv: SECRET_ENV,
    model: 'vendor/model-name',
    prompt: 'Say hi',
    sendSessionHeader: false,
    benchmarkId: '6f1d2c34-1111-4222-8333-444455556666',
    timeoutMs: 120000,
    providerCostUnit: null,
    ...overrides,
  };
}

const textEvent = (content: string): string =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const usageEvent = (usage: Record<string, unknown>): string =>
  `data: ${JSON.stringify({ choices: [], usage })}\n\n`;

function sseResponse(chunks: (string | Uint8Array)[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'content-type': 'text/event-stream' },
  });
}

interface CapturedCall {
  url: string;
  init: RequestInit;
}

function stubFetch(handler: (url: string, init: RequestInit) => Promise<Response> | Promise<never>): CapturedCall[] {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      calls.push({ url: String(input), init });
      return handler(String(input), init);
    }),
  );
  return calls;
}

async function runGateway(request: ChatCompletionsRequest, monotonic: number[]): Promise<StreamResult> {
  const gateway = new OpenAiChatCompletionsGateway({
    clock: new ScriptedClock(monotonic),
    appVersion: '0.1.0',
    environment: { [SECRET_ENV]: SECRET_VALUE },
  });
  return gateway.execute(request);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OpenAiChatCompletionsGateway', () => {
  it('streams content, usage and timings over the documented request', async () => {
    const calls = stubFetch(async () =>
      sseResponse([textEvent('Hello'), textEvent(' world'), usageEvent({ prompt_tokens: 4, completion_tokens: 6 }), 'data: [DONE]\n\n']),
    );
    const progress: string[] = [];
    const result = await runGateway(baseRequest({ providerCostUnit: 'usd', onProgress: (text) => progress.push(text) }), [0, 250, 1200]);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://provider.example/api/v1/chat/completions');
    expect(calls[0]?.init.method).toBe('POST');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${SECRET_VALUE}`);
    expect(headers.Accept).toBe('text/event-stream');
    expect(headers['User-Agent']).toBe('llm-arena/0.1.0');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      model: 'vendor/model-name',
      messages: [{ role: 'user', content: 'Say hi' }],
      stream: true,
      stream_options: { include_usage: true },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.text).toBe('Hello world');
    expect(result.ttftMs).toBe(250);
    expect(result.totalMs).toBe(1200);
    expect(result.usage).toEqual({ inputTokens: 4, outputTokens: 6 });
    expect(result.firstTextAtMs).toBe(250);
    expect(result.endedAtMs).toBe(1200);
    expect(progress).toEqual(['Hello', 'Hello world']);
  });

  it('sends the session header only when the provider enables it', async () => {
    const calls = stubFetch(async () => sseResponse(['data: [DONE]\n\n']));
    await runGateway(baseRequest({ sendSessionHeader: true }), [0, 100, 200]);
    expect((calls[0]?.init.headers as Record<string, string>)['x-opencode-session']).toBe(
      '6f1d2c34-1111-4222-8333-444455556666',
    );

    vi.unstubAllGlobals();
    const plainCalls = stubFetch(async () => sseResponse(['data: [DONE]\n\n']));
    await runGateway(baseRequest({ sendSessionHeader: false }), [0, 100, 200]);
    expect('x-opencode-session' in (plainCalls[0]?.init.headers as Record<string, string>)).toBe(false);
  });

  it('fails as configuration without any network call when the credential is missing', async () => {
    const calls = stubFetch(async () => {
      throw new Error('fetch must never be called without a credential');
    });
    const gateway = new OpenAiChatCompletionsGateway({
      clock: new ScriptedClock([0]),
      appVersion: '0.1.0',
      environment: {},
    });
    const result = await gateway.execute(baseRequest());
    expect(result).toMatchObject({
      ok: false,
      category: 'configuration',
      text: null,
      ttftMs: null,
      totalMs: null,
    });
    expect(calls).toHaveLength(0);
  });

  it('decodes multi-byte UTF-8 deltas split across chunk boundaries', async () => {
    const event = `${textEvent('héllo 🚀!')}data: [DONE]\n\n`;
    const bytes = new TextEncoder().encode(event);
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += 7) {
      chunks.push(bytes.slice(i, i + 7));
    }
    const calls = stubFetch(async () => sseResponse(chunks));
    const result = await runGateway(baseRequest(), [0, 100, 400]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toBe('héllo 🚀!');
    }
    expect(calls).toHaveLength(1);
  });

  it('starts TTFT only on the first non-empty text delta', async () => {
    stubFetch(async () =>
      sseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] })}\n\n`,
        ': keepalive\n\n',
        textEvent('first'),
        'data: [DONE]\n\n',
      ]),
    );
    const result = await runGateway(baseRequest(), [0, 300, 900]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ttftMs).toBe(300);
    }
  });

  it('keeps usage unknown when the provider never reports a valid pair', async () => {
    stubFetch(async () =>
      sseResponse([textEvent('hi'), usageEvent({ prompt_tokens: 'x', completion_tokens: 2 }), 'data: [DONE]\n\n']),
    );
    const result = await runGateway(baseRequest(), [0, 10, 20]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.usage).toBeNull();
    }
  });

  it('captures provider cost with its unit without ever replacing the estimate', async () => {
    stubFetch(async () =>
      sseResponse([
        textEvent('hi'),
        usageEvent({ prompt_tokens: 1, completion_tokens: 2, cost: 0.5 }),
        'data: [DONE]\n\n',
      ]),
    );
    const usd = await runGateway(baseRequest({ providerCostUnit: 'usd' }), [0, 10, 20]);
    expect(usd.ok && usd.providerCost).toEqual({ amount: '0.5', unit: 'usd' });

    vi.unstubAllGlobals();
    stubFetch(async () =>
      sseResponse([
        textEvent('hi'),
        usageEvent({ prompt_tokens: 1, completion_tokens: 2, cost: { amount: '1.25', unit: 'credits' } }),
        'data: [DONE]\n\n',
      ]),
    );
    const credits = await runGateway(baseRequest({ providerCostUnit: null }), [0, 10, 20]);
    expect(credits.ok && credits.providerCost).toEqual({ amount: '1.25', unit: 'credits' });
  });

  it('classifies a stream that ends without a terminal marker as invalid_response, keeping partial text', async () => {
    stubFetch(async () => sseResponse([textEvent('partial text only')]));
    const result = await runGateway(baseRequest(), [0, 50, 80]);
    expect(result).toMatchObject({
      ok: false,
      category: 'invalid_response',
      text: 'partial text only',
      ttftMs: 50,
      usage: null,
    });
  });

  it('classifies provider HTTP statuses and keeps the request ID without raw bodies', async () => {
    for (const [status, expected] of [
      [401, 'authentication'],
      [403, 'authentication'],
      [429, 'rate_limit'],
      [504, 'timeout'],
      [500, 'provider'],
    ] as const) {
      vi.unstubAllGlobals();
      stubFetch(async () =>
        new Response(JSON.stringify({ error: { message: `boom ${status}`, request_id: `req-${status}` } }), { status }),
      );
      const result = await runGateway(baseRequest(), [0, 10, 20]);
      expect(result).toMatchObject({ ok: false, category: expected, httpStatus: status, requestId: `req-${status}` });
      expect(JSON.stringify(result)).not.toContain('sentinel-gateway-secret');
    }
  });

  it('maps transport failures to the network category', async () => {
    stubFetch(async () => {
      throw new TypeError('fetch failed');
    });
    const result = await runGateway(baseRequest(), [0, 10, 20]);
    expect(result).toMatchObject({ ok: false, category: 'network' });
  });

  it('classifies a local timeout abort and keeps partial text without leaking secrets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(((_input: RequestInfo | URL, init: RequestInit = {}) => {
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
          });
        });
      }) as unknown as typeof fetch),
    );
    const gateway = new OpenAiChatCompletionsGateway({
      clock: new ScriptedClock([0, 5, 100]),
      appVersion: '0.1.0',
      environment: { [SECRET_ENV]: SECRET_VALUE },
    });
    const result = await gateway.execute(baseRequest({ timeoutMs: 10 }));
    expect(result).toMatchObject({ ok: false, category: 'timeout', text: null, ttftMs: null });
    expect(JSON.stringify(result)).not.toContain(SECRET_VALUE);
  }, 2000);

  it('abortActive cancels every in-flight provider request and the attempt settles quickly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(((_input: RequestInfo | URL, init: RequestInit = {}) => {
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
          });
        });
      }) as unknown as typeof fetch),
    );
    const gateway = new OpenAiChatCompletionsGateway({
      clock: new ScriptedClock([0, 5, 100]),
      appVersion: '0.1.0',
      environment: { [SECRET_ENV]: SECRET_VALUE },
    });

    const first = gateway.execute(baseRequest({ onProgress: () => undefined }));
    const second = gateway.execute(baseRequest({ onProgress: () => undefined }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    gateway.abortActive();

    const results = await Promise.all([first, second]);
    for (const result of results) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.category).toBe('timeout');
      }
    }
    expect(JSON.stringify(results)).not.toContain(SECRET_VALUE);
  }, 2000);
});
