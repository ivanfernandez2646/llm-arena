import { describe, expect, it } from 'vitest';
import { PriceRate } from '../../../../../src/contexts/arena/pricing/domain/PriceRate';
import { InvalidPriceRate } from '../../../../../src/contexts/arena/pricing/domain/InvalidPriceRate';

describe('PriceRate', () => {
  it('accepts zero, small, ordinary and 18-decimal rates', () => {
    expect(PriceRate.fromValue('0').value).toBe('0');
    expect(PriceRate.fromValue('0.000001').value).toBe('0.000001');
    expect(PriceRate.fromValue('12.5').value).toBe('12.5');
    expect(PriceRate.fromValue('0.123456789012345678').value).toBe(
      '0.123456789012345678',
    );
  });

  it('rejects whitespace-padded input (spec 002 §6 lists " 1 " as invalid)', () => {
    expect(() => PriceRate.fromValue('  3  ')).toThrow(InvalidPriceRate);
  });

  it('canonicalizes trailing fractional zeros and the trailing point', () => {
    expect(PriceRate.fromValue('1.50').value).toBe('1.5');
    expect(PriceRate.fromValue('1.5').value).toBe('1.5');
    expect(PriceRate.fromValue('2.0').value).toBe('2');
    expect(PriceRate.fromValue('0.100000').value).toBe('0.1');
  });

  it('rejects negative, exponent, sign, leading-zero and non-numeric input', () => {
    for (const invalid of ['-1', '1e-6', '1E6', '+1', ' 1 ', '01', '1.', '.5', '', 'abc', 'NaN', 'Infinity', '1.2.3']) {
      expect(() => PriceRate.fromValue(invalid), `expected rejection: "${invalid}"`).toThrow(
        InvalidPriceRate,
      );
    }
  });

  it('rejects a rate with more than 18 fractional digits', () => {
    expect(() => PriceRate.fromValue('0.1234567890123456789')).toThrow(InvalidPriceRate);
  });
});
