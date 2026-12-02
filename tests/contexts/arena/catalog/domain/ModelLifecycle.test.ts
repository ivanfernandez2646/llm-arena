import { describe, expect, it } from 'vitest';
import { ModelDisplayName } from '../../../../../src/contexts/arena/catalog/domain/ModelDisplayName';
import { ExternalModelId } from '../../../../../src/contexts/arena/catalog/domain/ExternalModelId';
import { Model } from '../../../../../src/contexts/arena/catalog/domain/Model';
import { ModelId } from '../../../../../src/contexts/arena/catalog/domain/ModelId';
import { ModelMother } from './Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('Model.create', () => {
  it('creates an active model with createdAt equal to updatedAt', () => {
    const createdAt = '2026-12-02T10:00:00.000Z';
    const model = Model.create({
      id: ModelId.fromValue(MotherCreator.uuid()),
      providerId: MotherCreator.uuid(),
      displayName: ModelDisplayName.fromValue('GPT mini'),
      externalModelId: ExternalModelId.fromValue('gpt-5-mini'),
      createdAt,
    });

    const primitives = model.toPrimitives();
    expect(primitives.active).toBe(true);
    expect(primitives.createdAt).toBe(createdAt);
    expect(primitives.updatedAt).toBe(createdAt);
  });
});

describe('Model.update', () => {
  it('changes only the provided fields and touches updatedAt', () => {
    const model = ModelMother.create({ displayName: 'Original', active: true });

    const updated = model.update(
      { displayName: ModelDisplayName.fromValue('Renamed') },
      '2026-12-02T11:00:00.000Z',
    );

    const primitives = updated.toPrimitives();
    expect(primitives.displayName).toBe('Renamed');
    expect(primitives.externalModelId).toBe(model.toPrimitives().externalModelId);
    expect(primitives.providerId).toBe(model.toPrimitives().providerId);
    expect(primitives.active).toBe(true);
    expect(primitives.createdAt).toBe(model.toPrimitives().createdAt);
    expect(primitives.updatedAt).toBe('2026-12-02T11:00:00.000Z');
  });

  it('does not mutate the original aggregate', () => {
    const model = ModelMother.create({ displayName: 'Original' });
    model.update({ displayName: ModelDisplayName.fromValue('Changed') }, '2026-12-02T11:00:00.000Z');
    expect(model.toPrimitives().displayName).toBe('Original');
  });
});

describe('Model.deactivate', () => {
  it('deactivates an active model', () => {
    const model = ModelMother.create({ active: true });

    const deactivated = model.deactivate('2026-12-02T11:00:00.000Z');

    expect(deactivated.toPrimitives().active).toBe(false);
    expect(deactivated.toPrimitives().updatedAt).toBe('2026-12-02T11:00:00.000Z');
  });

  it('is idempotent: deactivating an inactive model keeps its state and identity', () => {
    const model = ModelMother.create({ active: false });

    const deactivated = model.deactivate('2026-12-02T11:00:00.000Z');

    expect(deactivated.toPrimitives().active).toBe(false);
    expect(deactivated.toPrimitives().id).toBe(model.toPrimitives().id);
  });
});
