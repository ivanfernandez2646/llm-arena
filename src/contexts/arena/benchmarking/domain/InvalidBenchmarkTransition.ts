export class InvalidBenchmarkTransition extends Error {
  constructor(from: string, to: string) {
    super(`Invalid lifecycle transition from "${from}" to "${to}"`);
    this.name = 'InvalidBenchmarkTransition';
  }
}
