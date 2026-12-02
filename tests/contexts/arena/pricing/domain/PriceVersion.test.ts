import { describe, expect, it } from 'vitest';
import { PriceVersion } from '../../../../../src/contexts/arena/pricing/domain/PriceVersion';
import { PriceRate } from '../../../../../src/contexts/arena/pricing/domain/PriceRate';
import { PriceEffectiveFrom } from '../../../../../src/contexts/arena/pricing/domain/PriceEffectiveFrom';
import { PriceVersionId } from '../../../../../src/contexts/arena/pricing/domain/PriceVersionId';
import { InvalidPriceRate } from '../../../../../src/contexts/arena/pricing/domain/InvalidPriceRate';
import { InvalidPriceEffectiveFrom } from '../../../../../src/contexts/arena/pricing/domain/InvalidPriceEffectiveFrom';
import { PriceVersionMother } from './PriceVersion.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('PriceVersion', () => {
  it('round-trips through primitives with canonical decimal strings', () => {
    const version = PriceVersionMother.create({
      inputUsdPerMillion: '1.50',
      outputUsdPerMillion: '2.500',
    });

    const rebuilt = PriceVersion.fromPrimitives(version.toPrimitives());

    expect(rebuilt.toPrimitives()).toEqual({
      ...version.toPrimitives(),
      inputUsdPerMillion: '1.5',
      outputUsdPerMillion: '2.5',
    });
  });

  it('rejects a missing rate (spec 002 §4.2: both dimensions are required)', () => {
    expect(() =>
      PriceVersion.fromPrimitives({
        ...PriceVersionMother.random(),
        inputUsdPerMillion: '',
      }),
    ).toThrow(InvalidPriceRate);
  });

  it('rejects a negative rate', () => {
    expect(() =>
      PriceVersion.fromPrimitives({
        ...PriceVersionMother.random(),
        outputUsdPerMillion: '-2',
      }),
    ).toThrow(InvalidPriceRate);
  });

  it('rejects an instant without an explicit timezone', () => {
    expect(() =>
      PriceVersion.fromPrimitives({
        ...PriceVersionMother.random(),
        effectiveFrom: '2026-12-01T10:00:00',
      }),
    ).toThrow(InvalidPriceEffectiveFrom);
  });

  it('accepts a future-dated version without mutating anything', () => {
    const version = PriceVersionMother.create({
      effectiveFrom: '2099-01-01T00:00:00.000Z',
    });

    expect(version.isApplicableAt('2098-12-31T23:59:59.999Z')).toBe(false);
    expect(version.isApplicableAt('2099-01-01T00:00:00.000Z')).toBe(true);
  });

  it('is applicable exactly from its own instant onward', () => {
    const effectiveFrom = '2026-12-01T10:00:00.000Z';
    const version = PriceVersionMother.create({ effectiveFrom });

    expect(version.isApplicableAt('2026-12-01T09:59:59.999Z')).toBe(false);
    expect(version.isApplicableAt(effectiveFrom)).toBe(true);
    expect(version.isApplicableAt('2026-12-02T00:00:00.000Z')).toBe(true);
  });

  it('generates the id server-side through create', () => {
    const id = MotherCreator.uuid();
    const version = PriceVersion.create({
      id: PriceVersionId.fromValue(id),
      modelId: MotherCreator.uuid(),
      inputUsdPerMillion: PriceRate.fromValue('3'),
      outputUsdPerMillion: PriceRate.fromValue('0'),
      effectiveFrom: PriceEffectiveFrom.fromValue('2026-12-01T10:00:00Z'),
      sourceUrl: null,
      note: null,
      createdAt: '2026-12-01T09:00:00.000Z',
    });

    expect(version.toPrimitives().id).toBe(id);
    expect(version.toPrimitives().outputUsdPerMillion).toBe('0');
  });
});
