export class MetricsCalculator {
  static calculateTtft(t0: number, tFirst: number | null): number | null {
    if (tFirst === null) {
      return null;
    }
    return Math.round(tFirst - t0);
  }

  static calculateTotalTime(t0: number, tEnd: number): number {
    return Math.round(tEnd - t0);
  }

  static calculateGenerationThroughput(
    tFirst: number,
    tEnd: number,
    outputTokens: number | null,
    succeeded: boolean,
  ): number | null {
    if (!succeeded || outputTokens === null) {
      return null;
    }
    const generationSeconds = (tEnd - tFirst) / 1000;
    if (generationSeconds <= 0) {
      return null;
    }
    return outputTokens / generationSeconds;
  }
}
