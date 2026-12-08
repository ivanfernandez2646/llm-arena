import type { Clock } from '../../../shared/domain/Clock';
import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';

export class InterruptedBenchmarksRecoverer {
  constructor(
    private readonly repository: BenchmarkRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<void> {
    const resultIds = await this.repository.findNonTerminalResultIds();
    if (resultIds.length === 0) {
      return;
    }
    await this.repository.reconcileInterrupted(resultIds, this.clock.nowIso());
  }
}
