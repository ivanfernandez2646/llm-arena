import type { ModelPrimitives } from '../../../../../src/contexts/arena/catalog/domain/Model';
import { Model } from '../../../../../src/contexts/arena/catalog/domain/Model';
import { MotherCreator } from '../../../../support/MotherCreator';

// Provider IDs stay random: any UUID is a valid provider reference at the domain level.
export class ModelMother {
  /** Random valid primitives, overridable field by field through `overrides`. */
  static random(overrides: Partial<ModelPrimitives> = {}): ModelPrimitives {
    return {
      id: MotherCreator.uuid(),
      providerId: MotherCreator.uuid(),
      displayName: `Model ${MotherCreator.word()}`,
      externalModelId: `model-${MotherCreator.word()}`,
      active: true,
      createdAt: MotherCreator.isoInstant(),
      updatedAt: MotherCreator.isoInstant(),
      ...overrides,
    };
  }

  static create(overrides: Partial<ModelPrimitives> = {}): Model {
    return Model.fromPrimitives(ModelMother.random(overrides));
  }
}
