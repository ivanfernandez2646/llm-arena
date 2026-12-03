import { describe, expect, it } from 'vitest';
import { SseStreamParser } from '../../../../../../../src/contexts/arena/benchmarking/infrastructure/gateway/openai/SseStreamParser';

const encoder = new TextEncoder();

function parseChunks(
  chunks: string[],
  options: { defaultCostUnit?: 'usd' | 'credits' | null } = {},
): { deltas: string[]; usage: unknown; cost: unknown; done: boolean } {
  const deltas: string[] = [];
  const parser = new SseStreamParser({
    onTextDelta: (delta) => deltas.push(delta),
    defaultCostUnit: options.defaultCostUnit ?? null,
  });
  for (const chunk of chunks) {
    parser.push(encoder.encode(chunk));
  }
  parser.finish();
  return { deltas, usage: parser.usage, cost: parser.providerCost, done: parser.sawDoneMarker };
}

const streamEvent = (content: string): string =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const usageEvent = (usage: Record<string, unknown>): string =>
  `data: ${JSON.stringify({ choices: [], usage })}\n\n`;

describe('SseStreamParser', () => {
  it('extracts text deltas in order and reports the terminal marker', () => {
    const result = parseChunks([streamEvent('Hello'), streamEvent(' world'), 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual(['Hello', ' world']);
    expect(result.done).toBe(true);
    expect(result.usage).toBeNull();
    expect(result.cost).toBeNull();
  });

  it('handles LF and CRLF boundaries and a stream without a final blank line', () => {
    const result = parseChunks(['data: {"choices":[{"delta":{"content":"a"}}]}\r\n\r\ndata: [DONE]\r\n']);
    expect(result.deltas).toEqual(['a']);
    expect(result.done).toBe(true);
  });

  it('joins multiline data fields and keeps them as one event', () => {
    const payload = JSON.stringify({ choices: [{ delta: { content: 'x' } }] });
    const result = parseChunks([`data: ${payload.slice(0, 20)}\ndata: ${payload.slice(20)}\n\ndata: [DONE]\n\n`]);
    expect(result.deltas).toEqual(['x']);
  });

  it('ignores comments and keepalive lines', () => {
    const result = parseChunks([': keepalive\n\n', streamEvent('a'), ': ping\n', 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual(['a']);
    expect(result.done).toBe(true);
  });

  it('does not start text from role-only or empty deltas', () => {
    const roleEvent = `data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] })}\n\n`;
    const emptyEvent = `data: ${JSON.stringify({ choices: [{ delta: { content: '' } }] })}\n\n`;
    const result = parseChunks([roleEvent, emptyEvent, streamEvent('first'), 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual(['first']);
  });

  it('decodes multi-byte UTF-8 characters split across arbitrary chunk boundaries', () => {
    const payload = JSON.stringify({ choices: [{ delta: { content: 'héllo 🚀!' } }] });
    const event = `data: ${payload}\n\ndata: [DONE]\n\n`;
    const bytes = encoder.encode(event);
    const splits = [1, 5, 11, 17, 23, 29];
    const chunks: Uint8Array[] = [];
    let offset = 0;
    for (const split of splits) {
      if (split <= offset || split >= bytes.length) {
        continue;
      }
      chunks.push(bytes.slice(offset, split));
      offset = split;
    }
    chunks.push(bytes.slice(offset));
    const deltas: string[] = [];
    const parser = new SseStreamParser({ onTextDelta: (delta) => deltas.push(delta), defaultCostUnit: null });
    for (const chunk of chunks) {
      parser.push(chunk);
    }
    parser.finish();
    expect(deltas).toEqual(['héllo 🚀!']);
  });

  it('keeps the last valid usage pair and ignores malformed usage', () => {
    const result = parseChunks([
      usageEvent({ prompt_tokens: 5, completion_tokens: 7 }),
      usageEvent({ prompt_tokens: 1.5, completion_tokens: 7 }),
      usageEvent({ prompt_tokens: -1, completion_tokens: 7 }),
      usageEvent({ prompt_tokens: 9 }),
      usageEvent({ prompt_tokens: '10', completion_tokens: 2 }),
      usageEvent({ prompt_tokens: 20, completion_tokens: 30 }),
      'data: [DONE]\n\n',
    ]);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 30 });
  });

  it('stays unknown when no valid usage pair ever arrives', () => {
    const result = parseChunks([
      usageEvent({ prompt_tokens: 'x', completion_tokens: 1 }),
      usageEvent({ prompt_tokens: 1, completion_tokens: null }),
      'data: [DONE]\n\n',
    ]);
    expect(result.usage).toBeNull();
  });

  it('captures numeric provider cost with the configured unit', () => {
    const result = parseChunks([usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: 0.0123 }), 'data: [DONE]\n\n'], {
      defaultCostUnit: 'usd',
    });
    expect(result.cost).toEqual({ amount: '0.0123', unit: 'usd' });
  });

  it('does not capture numeric provider cost without a configured unit', () => {
    const result = parseChunks([usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: 0.5 }), 'data: [DONE]\n\n']);
    expect(result.cost).toBeNull();
  });

  it('prefers the wire unit when the cost arrives as an object', () => {
    const result = parseChunks(
      [usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: { amount: '0.25', unit: 'credits' } }), 'data: [DONE]\n\n'],
      { defaultCostUnit: 'usd' },
    );
    expect(result.cost).toEqual({ amount: '0.25', unit: 'credits' });
  });

  it('keeps a genuine zero cost when later costs are malformed', () => {
    const result = parseChunks(
      [
        usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: 0 }),
        usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: -3 }),
        usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: 'not-a-number' }),
        'data: [DONE]\n\n',
      ],
      { defaultCostUnit: 'credits' },
    );
    expect(result.cost).toEqual({ amount: '0', unit: 'credits' });
  });

  it('canonicalizes exponent-notation costs', () => {
    const result = parseChunks([usageEvent({ prompt_tokens: 1, completion_tokens: 1, cost: 1e-7 }), 'data: [DONE]\n\n'], {
      defaultCostUnit: 'credits',
    });
    expect(result.cost).toEqual({ amount: '0.0000001', unit: 'credits' });
  });

  it('does not treat a usage-only final chunk as text', () => {
    const result = parseChunks([usageEvent({ prompt_tokens: 3, completion_tokens: 4 }), 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual([]);
    expect(result.usage).toEqual({ inputTokens: 3, outputTokens: 4 });
  });

  it('does not report the terminal marker when the stream ends without it', () => {
    const result = parseChunks([streamEvent('partial')]);
    expect(result.done).toBe(false);
    expect(result.deltas).toEqual(['partial']);
  });

  it('ignores malformed JSON events without discarding the stream', () => {
    const result = parseChunks(['data: {not json}\n\n', streamEvent('ok'), 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual(['ok']);
    expect(result.done).toBe(true);
  });

  it('splits events correctly when a chunk ends mid-line', () => {
    const event = streamEvent('split');
    const half = Math.floor(event.length / 2);
    const result = parseChunks([event.slice(0, half), event.slice(half), 'data: [DONE]\n\n']);
    expect(result.deltas).toEqual(['split']);
  });
});
