import type { PriceVersionPrimitives } from '../../../../../src/contexts/arena/pricing/domain/PriceVersion';
import { PriceVersion } from '../../../../../src/contexts/arena/pricing/domain/PriceVersion';
import { MotherCreator } from '../../../../support/MotherCreator';

export class PriceVersionMother {
  static random(overrides: Partial<PriceVersionPrimitives> = {}): PriceVersionPrimitives {
    return {
      id: MotherCreator.uuid(),
      modelId: MotherCreator.uuid(),
      inputUsdPerMillion: `${MotherCreator.number({ min: 1, max: 200 })}`,
      outputUsdPerMillion: `${MotherCreator.number({ min: 1, max: 400 })}`,
      effectiveFrom: MotherCreator.isoInstant(),
      sourceUrl: null,
      note: null,
      createdAt: MotherCreator.isoInstant(),
      ...overrides,
    };
  }

  static create(overrides: Partial<PriceVersionPrimitives> = {}): PriceVersion {
    return PriceVersion.fromPrimitives(PriceVersionMother.random(overrides));
  }
}
