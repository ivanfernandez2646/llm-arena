export class InvalidBenchmarkOutcome extends Error {
  constructor(reason: string) {
    super(`Invalid benchmark outcome: ${reason}`);
    this.name = 'InvalidBenchmarkOutcome';
  }
}
