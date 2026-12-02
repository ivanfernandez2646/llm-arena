import { Model, type UpdateModelChanges } from '../../domain/Model';
import { ModelDisplayName } from '../../domain/ModelDisplayName';
import { ExternalModelId } from '../../domain/ExternalModelId';
import { ModelAlreadyExists } from '../../domain/ModelAlreadyExists';
import { ModelNotFound } from '../../domain/ModelNotFound';
import type { ModelRepository } from '../../domain/ModelRepository';
import type { Clock } from '../../../shared/domain/Clock';

export interface UpdateModelCommand {
  id: string;
  displayName?: string;
  externalModelId?: string;
  active?: boolean;
}

export class ModelUpdater {
  constructor(
    private readonly repository: ModelRepository,
    private readonly clock: Clock,
  ) {}

  async execute(command: UpdateModelCommand): Promise<Model> {
    const model = await this.repository.find(command.id);
    if (model === null) {
      throw new ModelNotFound(command.id);
    }

    const changes: Partial<UpdateModelChanges> = {};
    if (command.displayName !== undefined) {
      changes.displayName = ModelDisplayName.fromValue(command.displayName);
    }
    if (command.externalModelId !== undefined) {
      const externalModelId = ExternalModelId.fromValue(command.externalModelId);
      const primitives = model.toPrimitives();
      if (
        externalModelId.value !== primitives.externalModelId &&
        (await this.repository.existsByExternalId(
          primitives.providerId,
          externalModelId.value,
          command.id,
        ))
      ) {
        throw new ModelAlreadyExists(externalModelId.value);
      }
      changes.externalModelId = externalModelId;
    }
    if (command.active !== undefined) {
      changes.active = command.active;
    }

    const updated = model.update(changes, this.clock.nowIso());
    await this.repository.save(updated);
    return updated;
  }
}
