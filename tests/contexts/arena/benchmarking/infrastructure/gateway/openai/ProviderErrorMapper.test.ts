import { describe, expect, it } from 'vitest';
import { ProviderErrorMapper } from '../../../../../../../src/contexts/arena/benchmarking/infrastructure/gateway/openai/ProviderErrorMapper';

describe('ProviderErrorMapper', () => {
  it('classifies documented HTTP statuses into stable categories', () => {
    expect(ProviderErrorMapper.fromHttp(401, null, null).category).toBe('authentication');
    expect(ProviderErrorMapper.fromHttp(403, null, null).category).toBe('authentication');
    expect(ProviderErrorMapper.fromHttp(429, null, null).category).toBe('rate_limit');
    expect(ProviderErrorMapper.fromHttp(408, null, null).category).toBe('timeout');
    expect(ProviderErrorMapper.fromHttp(504, null, null).category).toBe('timeout');
    expect(ProviderErrorMapper.fromHttp(402, null, null).category).toBe('provider');
    expect(ProviderErrorMapper.fromHttp(404, null, null).category).toBe('provider');
    expect(ProviderErrorMapper.fromHttp(500, null, null).category).toBe('provider');
    expect(ProviderErrorMapper.fromHttp(401, null, null).httpStatus).toBe(401);
  });

  it('extracts a sanitized provider message and request ID without raw bodies', () => {
    const body = JSON.stringify({ error: { message: 'Insufficient credits', request_id: 'req_123' } });
    const mapped = ProviderErrorMapper.fromHttp(402, body, null);
    expect(mapped.category).toBe('provider');
    expect(mapped.message).toBe('Insufficient credits');
    expect(mapped.requestId).toBe('req_123');
    expect(JSON.stringify(mapped)).not.toContain('request_id');
  });

  it('caps oversized provider messages instead of returning them verbatim', () => {
    const body = JSON.stringify({ error: { message: 'x'.repeat(1000) } });
    const mapped = ProviderErrorMapper.fromHttp(500, body, null);
    expect(mapped.message).not.toBe('x'.repeat(1000));
    expect((mapped.message ?? '').length).toBeLessThanOrEqual(310);
  });

  it('takes the request ID from headers when present', () => {
    const headers = new Headers({ 'x-request-id': 'abc-1' });
    expect(ProviderErrorMapper.fromHttp(500, null, headers).requestId).toBe('abc-1');
  });

  it('never returns the raw body as the message', () => {
    const body = 'Internal provider stack trace\nwith lines\nand details';
    const mapped = ProviderErrorMapper.fromHttp(503, body, null);
    expect(mapped.message).toBe('The provider returned HTTP 503');
    expect(JSON.stringify(mapped)).not.toContain('stack trace');
  });

  it('maps abort-like transport failures to timeout', () => {
    const abort = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    expect(ProviderErrorMapper.fromTransport(abort).category).toBe('timeout');
    const timeoutError = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    expect(ProviderErrorMapper.fromTransport(timeoutError).category).toBe('timeout');
  });

  it('maps TypeError transport failures to network', () => {
    expect(ProviderErrorMapper.fromTransport(new TypeError('fetch failed')).category).toBe('network');
  });

  it('maps unclassified failures to unknown', () => {
    expect(ProviderErrorMapper.fromTransport(new Error('boom')).category).toBe('unknown');
    expect(ProviderErrorMapper.fromTransport('weird').category).toBe('unknown');
  });

  it('classifies missing credentials as configuration', () => {
    const mapped = ProviderErrorMapper.configuration('No credential is configured for X');
    expect(mapped.category).toBe('configuration');
    expect(mapped.httpStatus).toBeNull();
  });

  it('labels malformed streams as invalid_response', () => {
    expect(ProviderErrorMapper.invalidResponse('ended without a terminal marker').category).toBe('invalid_response');
  });
});
