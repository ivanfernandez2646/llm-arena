import type { Provider } from '../../../domain/Provider';
import type { ProviderRepository } from '../../../domain/ProviderRepository';

export class ProviderRepositoryMock implements ProviderRepository {
  private readonly activeResults: Provider[][] = [];
  private readonly searchResults: Provider[][] = [];
  private activeIndex = 0;
  private searchIndex = 0;
  private readonly foundById = new Map<string, Provider | null>();
  private readonly nameExistence = new Map<string, boolean>();
  readonly saved: Provider[] = [];

  willReturn(...batches: Provider[][]): this {
    this.activeResults.push(...batches);
    return this;
  }

  willSearchReturn(...batches: Provider[][]): this {
    this.searchResults.push(...batches);
    return this;
  }

  willFind(id: string, provider: Provider | null): this {
    this.foundById.set(id, provider);
    return this;
  }

  willAnswerNameExists(name: string, exists: boolean): this {
    this.nameExistence.set(name.trim().toLowerCase(), exists);
    return this;
  }

  async findActive(): Promise<Provider[]> {
    const result = this.activeResults[this.activeIndex] ?? [];
    this.activeIndex += 1;
    return result;
  }

  async search(_includeInactive: boolean): Promise<Provider[]> {
    const result = this.searchResults[this.searchIndex] ?? [];
    this.searchIndex += 1;
    return result;
  }

  async find(id: string): Promise<Provider | null> {
    return this.foundById.get(id) ?? null;
  }

  async save(provider: Provider): Promise<void> {
    this.saved.push(provider);
  }

  async existsByName(name: string, exceptId?: string): Promise<boolean> {
    const key = name.trim().toLowerCase();
    if (exceptId !== undefined) {
      return this.nameExistence.get(`${key}#${exceptId}`) ?? this.nameExistence.get(key) ?? false;
    }
    return this.nameExistence.get(key) ?? false;
  }
}
