import { InvalidArgumentError } from '../../../shared/domain/InvalidArgumentError';
import type { AttemptRunner, AttemptDispatchCommand } from './AttemptRunner';

export interface AttemptSchedulerDependencies {
  attemptRunner: AttemptRunner;
  dispatchConcurrency: number;
}

export class AttemptScheduler {
  private readonly queue: AttemptDispatchCommand[] = [];
  private readonly inFlight = new Set<Promise<void>>();
  private stopped = false;

  constructor(private readonly dependencies: AttemptSchedulerDependencies) {
    if (!Number.isInteger(dependencies.dispatchConcurrency) || dependencies.dispatchConcurrency < 1) {
      throw new InvalidArgumentError('dispatchConcurrency must be a positive integer');
    }
  }

  enqueue(command: AttemptDispatchCommand): void {
    if (this.stopped) {
      return;
    }
    this.queue.push(command);
    this.dispatchQueued();
  }

  stop(): Promise<void> {
    this.stopped = true;
    this.queue.length = 0;
    return Promise.allSettled([...this.inFlight]).then(() => undefined);
  }

  private dispatchQueued(): void {
    while (!this.stopped && this.inFlight.size < this.dependencies.dispatchConcurrency) {
      const command = this.queue.shift();
      if (command === undefined) {
        return;
      }
      const execution = this.dependencies.attemptRunner
        .execute(command)
        .catch(() => undefined)
        .finally(() => {
          this.inFlight.delete(execution);
          this.dispatchQueued();
        });
      this.inFlight.add(execution);
    }
  }
}
