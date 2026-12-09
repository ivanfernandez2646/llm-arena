export class Percentile {
  static linearInterpolation(values: number[], quantile: number): number | null {
    if (values.length === 0) {
      return null;
    }
    const sorted = [...values].sort((left, right) => left - right);
    const rank = (sorted.length - 1) * quantile;
    const lower = Math.floor(rank);
    const upper = Math.ceil(rank);
    const fraction = rank - lower;
    return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * fraction;
  }
}
