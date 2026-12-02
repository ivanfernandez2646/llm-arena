import { Provider, type UpdateProviderChanges } from '../../domain/Provider';
import { ProviderApiKeyEnv } from '../../domain/ProviderApiKeyEnv';
import { ProviderBaseUrl } from '../../domain/ProviderBaseUrl';
import { ProviderName } from '../../domain/ProviderName';
import { ProviderNameAlreadyExists } from '../../domain/ProviderNameAlreadyExists';
import { ProviderNotFound } from '../../domain/ProviderNotFound';
import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { Clock } from '../../../shared/domain/Clock';

export interface UpdateProviderCommand {
  id: string;
  name?: string;
  baseUrl?: string;
  apiKeyEnv?: string;
  sendSessionHeader?: boolean;
  active?: boolean;
}

export class ProviderUpdater {
  constructor(
    private readonly repository: ProviderRepository,
    private readonly clock: Clock,
  ) {}

  async execute(command: UpdateProviderCommand): Promise<Provider> {
    const provider = await this.repository.find(command.id);
    if (provider === null) {
      throw new ProviderNotFound(command.id);
    }

    const changes: Partial<UpdateProviderChanges> = {};
    if (command.name !== undefined) {
      const name = ProviderName.fromValue(command.name);
      if (this.isRename(provider.toPrimitives().name, name.value)) {
        if (await this.repository.existsByName(name.value, command.id)) {
          throw new ProviderNameAlreadyExists(name.value);
        }
      }
      changes.name = name;
    }
    if (command.baseUrl !== undefined) {
      changes.baseUrl = ProviderBaseUrl.fromValue(command.baseUrl);
    }
    if (command.apiKeyEnv !== undefined) {
      changes.apiKeyEnv = ProviderApiKeyEnv.fromValue(command.apiKeyEnv);
    }
    if (command.sendSessionHeader !== undefined) {
      changes.sendSessionHeader = command.sendSessionHeader;
    }
    if (command.active !== undefined) {
      changes.active = command.active;
    }

    const updated = provider.update(changes, this.clock.nowIso());
    await this.repository.save(updated);
    return updated;
  }

  private isRename(currentName: string, newName: string): boolean {
    return currentName.toLowerCase() !== newName.toLowerCase();
  }
}
