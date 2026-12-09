import type { TerminalBenchmarkSample } from '../../domain/TerminalBenchmarkSample';

export class TerminalBenchmarkSampleQueryMock {
  private samples: TerminalBenchmarkSample[] = [];

  willFind(samples: TerminalBenchmarkSample[]): this {
    this.samples = samples;
    return this;
  }

  async find(): Promise<TerminalBenchmarkSample[]> {
    return this.samples;
  }
}
