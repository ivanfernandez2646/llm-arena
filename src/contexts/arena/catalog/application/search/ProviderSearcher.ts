import type { Provider } from '../../domain/Provider';
import type { ProviderRepository } from '../../domain/ProviderRepository';

export class ProviderSearcher {
  constructor(private readonly repository: ProviderRepository) { }

  async execute(includeInactive: boolean): Promise<Provider[]> {
    return this.repository.search(includeInactive);
  }
}
