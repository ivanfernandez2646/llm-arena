import { ProviderNotFound } from '../../domain/ProviderNotFound';
import type { Provider } from '../../domain/Provider';
import type { ProviderRepository } from '../../domain/ProviderRepository';

export class ProviderFinder {
  constructor(private readonly repository: ProviderRepository) {}

  async execute(id: string): Promise<Provider> {
    const provider = await this.repository.find(id);
    if (provider === null) {
      throw new ProviderNotFound(id);
    }
    return provider;
  }
}
