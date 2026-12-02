import type { PriceVersion } from '../../../domain/PriceVersion';
import type { PriceVersionRepository } from '../../../domain/PriceVersionRepository';

export class PriceVersionRepositoryMock implements PriceVersionRepository {
  readonly saved: PriceVersion[] = [];
  private readonly applicableById = new Map<string, PriceVersion | null>();
  private readonly byModel = new Map<string, PriceVersion[]>();

  willSave(version: PriceVersion): this {
    this.saved.push(version);
    return this;
  }

  willFindApplicable(modelId: string, version: PriceVersion | null): this {
    this.applicableById.set(modelId, version);
    return this;
  }

  willSearchByModelReturn(modelId: string, versions: PriceVersion[]): this {
    this.byModel.set(modelId, versions);
    return this;
  }

  async save(version: PriceVersion): Promise<void> {
    this.saved.push(version);
  }

  async findApplicable(modelId: string, _at: string): Promise<PriceVersion | null> {
    return this.applicableById.get(modelId) ?? null;
  }

  async searchByModel(modelId: string): Promise<PriceVersion[]> {
    return this.byModel.get(modelId) ?? [];
  }
}
