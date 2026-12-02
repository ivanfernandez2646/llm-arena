import { ProviderNotFound } from '../../domain/ProviderNotFound';
import type { ProviderRepository } from '../../domain/ProviderRepository';
import type { Clock } from '../../../shared/domain/Clock';

export class ProviderDeactivator {
  constructor(
    private readonly repository: ProviderRepository,
    private readonly clock: Clock,
  ) { }

  async execute(id: string): Promise<void> {
    const provider = await this.repository.find(id);
    if (provider === null) {
      throw new ProviderNotFound(id);
    }

    await this.repository.save(provider.deactivate(this.clock.nowIso()));
  }
}
