import type { Provider } from '../../../domain/Provider';
import type { ProviderRepository } from '../../../domain/ProviderRepository';

export class ProviderRepositoryMock implements ProviderRepository {
  private readonly results: Provider[][] = [];
  private resultIndex = 0;

  willReturn(...batches: Provider[][]): this {
    this.results.push(...batches);
    return this;
  }

  async findActive(): Promise<Provider[]> {
    const result = this.results[this.resultIndex] ?? [];
    this.resultIndex += 1;
    return result;
  }
}
