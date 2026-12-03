import { describe, expect, it } from 'vitest';
import { Ttft } from '../../../../../src/contexts/arena/benchmarking/domain/Ttft';
import { TotalTime } from '../../../../../src/contexts/arena/benchmarking/domain/TotalTime';
import { GenerationThroughput } from '../../../../../src/contexts/arena/benchmarking/domain/GenerationThroughput';
import { TokenUsage } from '../../../../../src/contexts/arena/benchmarking/domain/TokenUsage';
import { ProviderReportedCost } from '../../../../../src/contexts/arena/benchmarking/domain/ProviderReportedCost';
import { CatalogSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/CatalogSnapshot';
import { PriceSnapshot } from '../../../../../src/contexts/arena/benchmarking/domain/PriceSnapshot';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('Ttft and TotalTime', () => {
  it('accepts null and non-negative integers', () => {
    expect(Ttft.fromValue(null).ms).toBeNull();
    expect(Ttft.fromValue(0).ms).toBe(0);
    expect(Ttft.fromValue(1234).ms).toBe(1234);
    expect(TotalTime.fromValue(null).ms).toBeNull();
    expect(TotalTime.fromValue(0).ms).toBe(0);
  });

  it('rejects fractional, negative and non-numeric values', () => {
    for (const invalid of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => Ttft.fromValue(invalid)).toThrow(InvalidArgumentError);
      expect(() => TotalTime.fromValue(invalid)).toThrow(InvalidArgumentError);
    }
  });
});

describe('GenerationThroughput', () => {
  it('canonicalizes whole and fractional values as decimal strings', () => {
    expect(GenerationThroughput.fromValue(42).tokensPerSecond).toBe('42');
    expect(GenerationThroughput.fromValue(12.5).tokensPerSecond).toBe('12.5');
    expect(GenerationThroughput.fromValue('7.2500').tokensPerSecond).toBe('7.25');
    expect(GenerationThroughput.fromValue(0).tokensPerSecond).toBe('0');
  });

  it('rejects negative and malformed values', () => {
    expect(() => GenerationThroughput.fromValue(-1)).toThrow(InvalidArgumentError);
    expect(() => GenerationThroughput.fromValue('abc')).toThrow(InvalidArgumentError);
    expect(() => GenerationThroughput.fromValue(null)).toThrow(InvalidArgumentError);
  });
});

describe('TokenUsage', () => {
  it('keeps provider-reported counts and source together', () => {
    const usage = TokenUsage.reported(12, 34);
    expect(usage.primitives).toEqual({ inputTokens: 12, outputTokens: 34, source: 'provider_reported' });
    expect(TokenUsage.reported(null, null).source).toBe('none');
    expect(
      TokenUsage.fromPrimitives({ inputTokens: null, outputTokens: null, source: 'none' }).primitives,
    ).toEqual({ inputTokens: null, outputTokens: null, source: 'none' });
  });

  it('rejects fractional or negative token counts', () => {
    for (const invalid of [-1, 1.5]) {
      expect(() => TokenUsage.fromPrimitives({ inputTokens: invalid, outputTokens: 0, source: 'provider_reported' })).toThrow(
        InvalidArgumentError,
      );
      expect(() => TokenUsage.fromPrimitives({ inputTokens: 0, outputTokens: invalid, source: 'provider_reported' })).toThrow(
        InvalidArgumentError,
      );
    }
  });

  it('rejects unknown sources', () => {
    expect(() =>
      TokenUsage.fromPrimitives({ inputTokens: 1, outputTokens: 1, source: 'estimated' as never }),
    ).toThrow(InvalidArgumentError);
  });
});

describe('ProviderReportedCost', () => {
  it('keeps the original unit without conversion', () => {
    expect(ProviderReportedCost.fromValue('0.0123', 'usd').toPrimitives()).toEqual({
      amount: '0.0123',
      unit: 'usd',
    });
    expect(ProviderReportedCost.fromValue('5', 'credits').toPrimitives()).toEqual({
      amount: '5',
      unit: 'credits',
    });
    expect(ProviderReportedCost.fromValue('0', 'usd').amount).toBe('0');
  });

  it('rejects malformed amounts and unknown units', () => {
    expect(() => ProviderReportedCost.fromValue('-1', 'usd')).toThrow(InvalidArgumentError);
    expect(() => ProviderReportedCost.fromValue('1e-5', 'usd')).toThrow(InvalidArgumentError);
    expect(() => ProviderReportedCost.fromValue('1', 'euros')).toThrow(InvalidArgumentError);
  });
});

describe('CatalogSnapshot', () => {
  it('carries the four safe identity fields', () => {
    const snapshot = CatalogSnapshot.fromPrimitives({
      providerName: 'OpenRouter',
      providerProtocol: 'openai_chat_completions',
      modelDisplayName: 'GPT mini',
      externalModelId: 'gpt-5-mini',
    });
    expect(snapshot.primitives.providerName).toBe('OpenRouter');
    expect(snapshot.primitives.externalModelId).toBe('gpt-5-mini');
  });

  it('rejects empty snapshot fields', () => {
    expect(() =>
      CatalogSnapshot.fromPrimitives({
        providerName: '',
        providerProtocol: 'openai_chat_completions',
        modelDisplayName: 'GPT mini',
        externalModelId: 'gpt-5-mini',
      }),
    ).toThrow(InvalidArgumentError);
  });
});

describe('PriceSnapshot', () => {
  it('carries a full applicable price', () => {
    const snapshot = PriceSnapshot.fromPrimitives({
      priceId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      inputRate: '0.5',
      outputRate: '1.5',
    });
    expect(snapshot.hasPrice).toBe(true);
    expect(snapshot.primitives.priceId).toBe('f47ac10b-58cc-4372-a567-0e02b2c3d479');
  });

  it('represents an absent price explicitly', () => {
    const snapshot = PriceSnapshot.none();
    expect(snapshot.hasPrice).toBe(false);
    expect(snapshot.primitives).toEqual({ priceId: null, inputRate: null, outputRate: null });
  });

  it('rejects half a price or malformed rates', () => {
    expect(() =>
      PriceSnapshot.fromPrimitives({ priceId: null, inputRate: '1', outputRate: null }),
    ).toThrow(InvalidArgumentError);
    expect(() =>
      PriceSnapshot.fromPrimitives({ priceId: null, inputRate: '1e-5', outputRate: '2' }),
    ).toThrow(InvalidArgumentError);
  });
});
