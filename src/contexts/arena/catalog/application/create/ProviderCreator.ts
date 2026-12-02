import { Provider } from '../../domain/Provider';
import { ProviderId } from '../../domain/ProviderId';
import { ProviderApiKeyEnv } from '../../domain/ProviderApiKeyEnv';
import { ProviderBaseUrl } from '../../domain/ProviderBaseUrl';
import { ProviderName } from '../../domain/ProviderName';
import { ProviderNameAlreadyExists } from '../../domain/ProviderNameAlreadyExists';
import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { Clock } from '../../../shared/domain/Clock';
import type { UuidGenerator } from '../../../shared/domain/UuidGenerator';

export interface CreateProviderCommand {
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  sendSessionHeader: boolean;
}

export class ProviderCreator {
  constructor(
    private readonly repository: ProviderRepository,
    private readonly uuidGenerator: UuidGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(command: CreateProviderCommand): Promise<Provider> {
    if (await this.repository.existsByName(command.name)) {
      throw new ProviderNameAlreadyExists(command.name.trim());
    }

    const provider = Provider.create({
      id: ProviderId.fromValue(this.uuidGenerator.generate()),
      name: ProviderName.fromValue(command.name),
      baseUrl: ProviderBaseUrl.fromValue(command.baseUrl),
      apiKeyEnv: ProviderApiKeyEnv.fromValue(command.apiKeyEnv),
      sendSessionHeader: command.sendSessionHeader,
      createdAt: this.clock.nowIso(),
    });
    await this.repository.save(provider);
    return provider;
  }
}
