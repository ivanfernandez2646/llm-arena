import type { TerminalBenchmarkSample } from '../../domain/TerminalBenchmarkSample';
import type { TerminalBenchmarkSampleQuery } from '../../domain/TerminalBenchmarkSampleQuery';

export class TerminalBenchmarkSamplesFinder {
  constructor(private readonly query: TerminalBenchmarkSampleQuery) {}

  async execute(): Promise<TerminalBenchmarkSample[]> {
    return this.query.find();
  }
}
