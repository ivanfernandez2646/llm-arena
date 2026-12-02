import { describe, expect, it } from 'vitest';
import { Provider } from '../../../../../src/contexts/arena/catalog/domain/Provider';
import { ProviderId } from '../../../../../src/contexts/arena/catalog/domain/ProviderId';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';
import { ProviderMother } from './Provider.mother';

describe('Provider', () => {
  it('builds a valid aggregate from the mother primitives', () => {
    const primitives = ProviderMother.random();
    expect(Provider.fromPrimitives(primitives).toPrimitives()).toEqual(primitives);
  });

  it('round-trips primitives through fromPrimitives and toPrimitives', () => {
    const primitives = ProviderMother.random({ sendSessionHeader: true, active: false });
    expect(Provider.fromPrimitives(primitives).toPrimitives()).toEqual(primitives);
  });

  it('rejects an empty name', () => {
    expect(() => ProviderMother.create({ name: '   ' })).toThrow(InvalidArgumentError);
  });

  it('rejects an empty base URL', () => {
    expect(() => ProviderMother.create({ baseUrl: '' })).toThrow(InvalidArgumentError);
  });

  it('rejects an empty API key environment variable', () => {
    expect(() => ProviderMother.create({ apiKeyEnv: '' })).toThrow(InvalidArgumentError);
  });
});

describe('ProviderId', () => {
  it('accepts a valid UUID', () => {
    expect(ProviderId.fromValue('0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01').value).toBe(
      '0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01',
    );
  });

  it('rejects a non-UUID', () => {
    expect(() => ProviderId.fromValue('not-a-uuid')).toThrow(InvalidArgumentError);
  });

  it('rejects an empty value', () => {
    expect(() => ProviderId.fromValue(' ')).toThrow(InvalidArgumentError);
  });
});
