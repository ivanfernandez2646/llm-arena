import { Model } from '../../domain/Model';
import { ModelId } from '../../domain/ModelId';
import { ModelDisplayName } from '../../domain/ModelDisplayName';
import { ExternalModelId } from '../../domain/ExternalModelId';
import { ModelAlreadyExists } from '../../domain/ModelAlreadyExists';
import { ProviderNotFound } from '../../domain/ProviderNotFound';
import type { ModelRepository } from '../../domain/ModelRepository';
import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { Clock } from '../../../shared/domain/Clock';
import type { UuidGenerator } from '../../../shared/domain/UuidGenerator';

export interface CreateModelCommand {
  providerId: string;
  displayName: string;
  externalModelId: string;
}

export class ModelCreator {
  constructor(
    private readonly modelRepository: ModelRepository,
    private readonly providerRepository: ProviderRepository,
    private readonly uuidGenerator: UuidGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(command: CreateModelCommand): Promise<Model> {
    // A model cannot be created for a provider that does not exist (spec §4.2).
    const provider = await this.providerRepository.find(command.providerId);
    if (provider === null) {
      throw new ProviderNotFound(command.providerId);
    }

    if (
      await this.modelRepository.existsByExternalId(
        command.providerId,
        command.externalModelId.trim(),
      )
    ) {
      throw new ModelAlreadyExists(command.externalModelId.trim());
    }

    const model = Model.create({
      id: ModelId.fromValue(this.uuidGenerator.generate()),
      providerId: command.providerId,
      displayName: ModelDisplayName.fromValue(command.displayName),
      externalModelId: ExternalModelId.fromValue(command.externalModelId),
      createdAt: this.clock.nowIso(),
    });
    await this.modelRepository.save(model);
    return model;
  }
}
