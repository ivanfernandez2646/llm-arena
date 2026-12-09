import type { TerminalBenchmarkSample } from './TerminalBenchmarkSample';

export interface TerminalBenchmarkSampleQuery {
  find(): Promise<TerminalBenchmarkSample[]>;
}
