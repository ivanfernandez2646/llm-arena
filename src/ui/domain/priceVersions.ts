import type { PriceVersion } from './types';

/** Returns the newest price version effective on or before the given UTC day. */
export function findPriceVersionOn(prices: PriceVersion[], modelId: string, day: string): PriceVersion | null {
  let applicable: PriceVersion | null = null;
  for (const price of prices) {
    if (price.modelId !== modelId || price.effectiveFrom > day) continue;
    if (applicable === null || price.effectiveFrom > applicable.effectiveFrom) applicable = price;
  }
  return applicable;
}

export function formatPriceLabel(price: PriceVersion): string {
  return `Effective ${price.effectiveFrom}: $${price.inputUsdPerMillion.toFixed(2)} in / $${price.outputUsdPerMillion.toFixed(2)} out per 1M`;
}
