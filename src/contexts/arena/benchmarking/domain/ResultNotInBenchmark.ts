export class ResultNotInBenchmark extends Error {
  constructor(resultId: string) {
    super(`Result ${resultId} does not belong to this benchmark`);
    this.name = 'ResultNotInBenchmark';
  }
}
