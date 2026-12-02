import type { Model } from '../../../domain/Model';
import type { ModelRepository } from '../../../domain/ModelRepository';

export class ModelRepositoryMock implements ModelRepository {
  private readonly searchResults: Model[][] = [];
  private searchIndex = 0;
  private readonly foundById = new Map<string, Model | null>();
  private readonly externalExistence = new Map<string, boolean>();
  readonly saved: Model[] = [];

  willSearchReturn(...batches: Model[][]): this {
    this.searchResults.push(...batches);
    return this;
  }

  willFind(id: string, model: Model | null): this {
    this.foundById.set(id, model);
    return this;
  }

  willAnswerExternalIdExists(providerId: string, externalModelId: string, exists: boolean): this {
    this.externalExistence.set(`${providerId}#${externalModelId}`, exists);
    return this;
  }

  async search(_providerId: string | null, _includeInactive: boolean): Promise<Model[]> {
    const result = this.searchResults[this.searchIndex] ?? [];
    this.searchIndex += 1;
    return result;
  }

  async find(id: string): Promise<Model | null> {
    return this.foundById.get(id) ?? null;
  }

  async save(model: Model): Promise<void> {
    this.saved.push(model);
  }

  async existsByExternalId(
    providerId: string,
    externalModelId: string,
    exceptId?: string,
  ): Promise<boolean> {
    const key = `${providerId}#${externalModelId}`;
    if (exceptId !== undefined) {
      return this.externalExistence.get(`${key}#${exceptId}`) ?? this.externalExistence.get(key) ?? false;
    }
    return this.externalExistence.get(key) ?? false;
  }
}
