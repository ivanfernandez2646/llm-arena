import { describe, expect, it } from 'vitest';
import { CommonSettings } from '../../../../../src/contexts/arena/benchmarking/domain/CommonSettings';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('CommonSettings', () => {
  it('defaults to the spec 003 initial snapshot', () => {
    expect(CommonSettings.default().primitives).toEqual({
      version: 1,
      stream: true,
      streamOptions: { includeUsage: true },
      systemPrompt: '',
      temperature: null,
      maxOutputTokens: null,
      requestTimeoutMs: 120000,
    });
  });

  it('serializes to JSON and round-trips through fromValue', () => {
    const settings = CommonSettings.default();
    const parsed = CommonSettings.fromValue(JSON.parse(settings.toJson()));
    expect(parsed.primitives).toEqual(settings.primitives);
  });

  it('ignores unknown future keys on read', () => {
    const parsed = CommonSettings.fromValue({
      ...CommonSettings.default().primitives,
      futureKey: 'ignored',
    });
    expect(parsed.primitives.version).toBe(1);
  });

  it('rejects malformed snapshots instead of substituting defaults', () => {
    const valid = CommonSettings.default().primitives;
    const cases: unknown[] = [
      null,
      'not-an-object',
      [],
      { ...valid, version: 0 },
      { ...valid, version: '1' },
      { ...valid, stream: 'yes' },
      { ...valid, streamOptions: null },
      { ...valid, streamOptions: {} },
      { ...valid, streamOptions: { includeUsage: 'true' } },
      { ...valid, systemPrompt: 3 },
      { ...valid, temperature: -1 },
      { ...valid, temperature: '0.5' },
      { ...valid, maxOutputTokens: 0 },
      { ...valid, requestTimeoutMs: -5 },
    ];
    for (const invalid of cases) {
      expect(() => CommonSettings.fromValue(invalid)).toThrow(InvalidArgumentError);
    }
  });

  it('is frozen, so callers cannot mutate the shared snapshot', () => {
    const settings = CommonSettings.default();
    expect(Object.isFrozen(settings.primitives)).toBe(true);
    expect(Object.isFrozen(settings.primitives.streamOptions)).toBe(true);
    expect(settings.requestTimeoutMs).toBe(120000);
  });
});
