export class BenchmarkNotFound extends Error {
  constructor(id: string) {
    super(`Benchmark ${id} was not found`);
    this.name = 'BenchmarkNotFound';
  }
}
