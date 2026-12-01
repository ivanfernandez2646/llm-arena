import type { Provider } from '../../domain/Provider';
import type { ProviderRepository } from '../../domain/ProviderRepository';

export class ActiveProvidersFinder {
  constructor(private readonly repository: ProviderRepository) {}

  async execute(): Promise<Provider[]> {
    return this.repository.findActive();
  }
}
