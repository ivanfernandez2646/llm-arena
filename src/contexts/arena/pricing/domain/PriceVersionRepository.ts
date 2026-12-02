import type { PriceVersion } from './PriceVersion';

export interface PriceVersionRepository {
  save(version: PriceVersion): Promise<void>;
  findApplicable(modelId: string, at: string): Promise<PriceVersion | null>;
  searchByModel(modelId: string): Promise<PriceVersion[]>;
}
