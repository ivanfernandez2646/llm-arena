import { describe, expect, it } from 'vitest';
import { OpenAiRequestMapper } from '../../../../../../../src/contexts/arena/benchmarking/infrastructure/gateway/openai/OpenAiRequestMapper';
import type { ChatCompletionsRequest } from '../../../../../../../src/contexts/arena/benchmarking/domain/ChatCompletionsGateway';

function baseRequest(overrides: Partial<ChatCompletionsRequest> = {}): ChatCompletionsRequest {
  return {
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: 'ARENA_TEST_KEY',
    model: 'vendor/model-name',
    prompt: 'Say hi',
    sendSessionHeader: false,
    benchmarkId: '6f1d2c34-1111-4222-8333-444455556666',
    timeoutMs: 120000,
    providerCostUnit: null,
    ...overrides,
  };
}

describe('OpenAiRequestMapper', () => {
  it('builds the documented URL, headers and streaming body', () => {
    const mapped = OpenAiRequestMapper.map(baseRequest(), 'secret-value', '0.1.0');
    expect(mapped.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(mapped.headers).toEqual({
      Authorization: 'Bearer secret-value',
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'User-Agent': 'llm-arena/0.1.0',
    });
    expect(JSON.parse(mapped.body)).toEqual({
      model: 'vendor/model-name',
      messages: [{ role: 'user', content: 'Say hi' }],
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  it('normalizes trailing slashes on the base URL', () => {
    const withSlash = OpenAiRequestMapper.map(baseRequest({ baseUrl: 'https://opencode.ai/inference/openai/v1/' }), 's', '0.1.0');
    expect(withSlash.url).toBe('https://opencode.ai/inference/openai/v1/chat/completions');
    const withMany = OpenAiRequestMapper.map(baseRequest({ baseUrl: 'http://localhost:11434/v1///' }), 's', '0.1.0');
    expect(withMany.url).toBe('http://localhost:11434/v1/chat/completions');
  });

  it('sends the session header only when the provider enables it', () => {
    const withHeader = OpenAiRequestMapper.map(baseRequest({ sendSessionHeader: true }), 's', '0.1.0');
    expect(withHeader.headers['x-opencode-session']).toBe('6f1d2c34-1111-4222-8333-444455556666');
    const withoutHeader = OpenAiRequestMapper.map(baseRequest({ sendSessionHeader: false }), 's', '0.1.0');
    expect('x-opencode-session' in withoutHeader.headers).toBe(false);
  });

  it('never includes tuning fields that the common settings do not define', () => {
    const mapped = OpenAiRequestMapper.map(baseRequest(), 's', '0.1.0');
    const body = JSON.parse(mapped.body) as Record<string, unknown>;
    expect('temperature' in body).toBe(false);
    expect('max_tokens' in body).toBe(false);
    expect(JSON.stringify(body)).not.toContain('system');
  });
});
