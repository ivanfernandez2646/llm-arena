export interface PriceVersionSummary {
  modelId: string;
  effectiveFrom: string;
}

export function applicableVersion(
  versions: PriceVersionSummary[],
  at: string,
): PriceVersionSummary | null {
  const applicable = versions
    .filter((version) => version.effectiveFrom <= at)
    .sort((a, b) =>
      a.effectiveFrom === b.effectiveFrom ? 0 : a.effectiveFrom < b.effectiveFrom ? -1 : 1,
    );
  return applicable.at(-1) ?? null;
}

export function modelsWithoutApplicablePrice(
  modelIds: string[],
  versionsByModel: Map<string, PriceVersionSummary[]>,
  at: string,
): string[] {
  return modelIds.filter((modelId) => applicableVersion(versionsByModel.get(modelId) ?? [], at) === null);
}
