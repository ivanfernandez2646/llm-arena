import { describe, expect, it, vi } from 'vitest';
import { AttemptScheduler } from '../../../../../../src/contexts/arena/benchmarking/application/run/AttemptScheduler';
import type { AttemptRunner, AttemptDispatchCommand } from '../../../../../../src/contexts/arena/benchmarking/application/run/AttemptRunner';
import type { Clock } from '../../../../../../src/contexts/arena/shared/domain/Clock';

const BENCHMARK_ID = '11111111-1111-4111-8111-111111111111';

function dispatch(resultId: string): AttemptDispatchCommand {
  return {
    benchmarkId: BENCHMARK_ID,
    resultId,
    providerId: '44444444-4444-4444-8444-444444444444',
    request: {
      baseUrl: 'https://provider.example/api/v1',
      apiKeyEnv: 'ARENA_TEST_KEY',
      model: 'vendor/model-name',
      sendSessionHeader: false,
      providerCostUnit: null,
    },
  };
}

interface DeferredExecution {
  resultId: string;
  t0: number;
  resolve: () => void;
}

class MutableClock implements Clock {
  monotonic = 0;

  nowIso(): string {
    return '2026-12-08T10:00:00.000Z';
  }

  monotonicMs(): number {
    return this.monotonic;
  }
}

function createRunnerHarness(clock: MutableClock): {
  runner: AttemptRunner;
  executions: DeferredExecution[];
} {
  const executions: DeferredExecution[] = [];
  const runner = {
    execute: vi.fn((command: AttemptDispatchCommand) => {
      const t0 = clock.monotonicMs();
      return new Promise<void>((resolve) => {
        executions.push({ resultId: command.resultId, t0, resolve });
      });
    }),
  } as unknown as AttemptRunner;
  return { runner, executions };
}

async function waitForMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('AttemptScheduler', () => {
  it('rejects a non-positive or non-integer concurrency', () => {
    const { runner } = createRunnerHarness(new MutableClock());
    expect(() => new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 0 })).toThrow();
    expect(() => new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 1.5 })).toThrow();
  });

  it('runs at most the configured concurrency and starts the next attempt when one settles', async () => {
    const clock = new MutableClock();
    const { runner, executions } = createRunnerHarness(clock);
    const scheduler = new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 2 });

    for (const resultId of ['r1', 'r2', 'r3', 'r4']) {
      scheduler.enqueue(dispatch(resultId));
    }
    await waitForMicrotasks();

    expect(executions.map((execution) => execution.resultId)).toEqual(['r1', 'r2']);

    executions[0]?.resolve();
    await waitForMicrotasks();

    expect(executions.map((execution) => execution.resultId)).toEqual(['r1', 'r2', 'r3']);
    expect(runner.execute).toHaveBeenCalledTimes(3);

    executions[1]?.resolve();
    executions[2]?.resolve();
    await waitForMicrotasks();
    expect(executions.map((execution) => execution.resultId)).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  it('takes the queued attempt t0 at its own dispatch, never at enqueue time', async () => {
    const clock = new MutableClock();
    const { runner, executions } = createRunnerHarness(clock);
    const scheduler = new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 1 });

    scheduler.enqueue(dispatch('r1'));
    scheduler.enqueue(dispatch('r2'));
    await waitForMicrotasks();

    const startedT0 = executions[0]?.t0 ?? 0;
    clock.monotonic = 9000;
    executions[0]?.resolve();
    await waitForMicrotasks();

    expect(startedT0).toBe(0);
    expect(executions[1]?.t0).toBe(9000);
    expect(executions[1]?.t0).toBeGreaterThan(startedT0);
  });

  it('keeps the other attempts running when one attempt rejects', async () => {
    const runner = {
      execute: vi.fn<(command: AttemptDispatchCommand) => Promise<void>>()
        .mockRejectedValueOnce(new Error('the attempt exploded'))
        .mockResolvedValue(undefined),
    } as unknown as AttemptRunner;
    const scheduler = new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 2 });

    scheduler.enqueue(dispatch('r1'));
    scheduler.enqueue(dispatch('r2'));
    await waitForMicrotasks();
    expect(runner.execute).toHaveBeenCalledTimes(2);

    scheduler.enqueue(dispatch('r3'));
    await waitForMicrotasks();
    expect(runner.execute).toHaveBeenCalledTimes(3);
    expect((runner.execute as ReturnType<typeof vi.fn>).mock.calls.map((call) => (call[0] as AttemptDispatchCommand).resultId)).toEqual([
      'r1',
      'r2',
      'r3',
    ]);
  });

  it('stops dispatching queued attempts and lets active work settle', async () => {
    const clock = new MutableClock();
    const { runner, executions } = createRunnerHarness(clock);
    const scheduler = new AttemptScheduler({ attemptRunner: runner, dispatchConcurrency: 1 });

    scheduler.enqueue(dispatch('r1'));
    scheduler.enqueue(dispatch('r2'));
    scheduler.enqueue(dispatch('r3'));
    await waitForMicrotasks();

    expect(runner.execute).toHaveBeenCalledTimes(1);

    const stopped = scheduler.stop();
    clock.monotonic = 5000;
    executions[0]?.resolve();
    await expect(stopped).resolves.toBeUndefined();

    expect(runner.execute).toHaveBeenCalledTimes(1);
    expect(executions.map((execution) => execution.resultId)).toEqual(['r1']);

    scheduler.enqueue(dispatch('r4'));
    await waitForMicrotasks();
    expect(runner.execute).toHaveBeenCalledTimes(1);
  });
});
