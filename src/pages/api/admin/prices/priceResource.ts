import type { PriceVersion } from '../../../../contexts/arena/pricing/domain/PriceVersion';

export interface PriceResource {
  id: string;
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl: string | null;
  note: string | null;
  createdAt: string;
}

export function toPriceResource(version: PriceVersion): PriceResource {
  return version.toPrimitives();
}
