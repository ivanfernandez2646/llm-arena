import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  registerGracefulShutdown,
  shutdownGracefully,
  type GracefulShutdownContainer,
  type ShutdownSignalRegistry,
} from '../../src/composition/gracefulShutdown';

interface FakeRegistryState {
  listeners: Map<string, () => void>;
  exitCodes: number[];
}

function createRegistry(): { registry: ShutdownSignalRegistry; state: FakeRegistryState } {
  const state: FakeRegistryState = { listeners: new Map(), exitCodes: [] };
  const registry: ShutdownSignalRegistry = {
    on: vi.fn((signal, listener) => {
      state.listeners.set(signal, listener);
    }),
    removeListener: vi.fn((signal) => {
      state.listeners.delete(signal);
    }),
    exit: vi.fn((code) => {
      state.exitCodes.push(code);
    }),
  };
  return { registry, state };
}

function createContainerFixture(options: { stopHangs?: boolean } = {}): {
  container: GracefulShutdownContainer;
  abortActive: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
} {
  const stop = vi.fn(
    options.stopHangs === true
      ? () => new Promise<void>(() => undefined)
      : () => Promise.resolve(),
  );
  const container = {
    attemptScheduler: { stop },
    chatCompletionsGateway: { abortActive: vi.fn() },
    close: vi.fn(() => Promise.resolve()),
  } as unknown as GracefulShutdownContainer;
  const abortActive = (container.chatCompletionsGateway as { abortActive: ReturnType<typeof vi.fn> }).abortActive;
  return { container, abortActive, stop, close: container.close as ReturnType<typeof vi.fn> };
}

describe('graceful shutdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('registers SIGTERM and SIGINT listeners on the registry', () => {
    const { registry, state } = createRegistry();
    const { container } = createContainerFixture();

    registerGracefulShutdown(container, registry);

    expect(state.listeners.has('SIGTERM')).toBe(true);
    expect(state.listeners.has('SIGINT')).toBe(true);
  });

  it('aborts active requests, stops new dispatch, flushes and closes with exit code 0 on SIGTERM', async () => {
    const { registry, state } = createRegistry();
    const { container, abortActive, stop, close } = createContainerFixture();
    registerGracefulShutdown(container, registry);

    const listener = state.listeners.get('SIGTERM');
    listener?.();

    await vi.waitFor(() => {
      expect(state.exitCodes).toEqual([0]);
    });

    expect(stop).toHaveBeenCalledTimes(1);
    expect(abortActive).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(state.listeners.has('SIGTERM')).toBe(false);
    expect(state.listeners.has('SIGINT')).toBe(false);
  });

  it('ignores a repeated signal once shutdown has started', async () => {
    const { registry, state } = createRegistry();
    const { container, stop, close } = createContainerFixture();
    registerGracefulShutdown(container, registry);

    const listener = state.listeners.get('SIGINT');
    listener?.();
    listener?.();

    await vi.waitFor(() => {
      expect(state.exitCodes).toEqual([0]);
    });

    expect(stop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('exits with code 1 when the scheduler or the container fails to shut down', async () => {
    const { registry, state } = createRegistry();
    const stop = vi.fn(() => Promise.reject(new Error('stop exploded')));
    const container = {
      attemptScheduler: { stop },
      chatCompletionsGateway: { abortActive: vi.fn() },
      close: vi.fn(() => Promise.resolve()),
    } as unknown as GracefulShutdownContainer;

    await expect(shutdownGracefully(container, registry)).resolves.toBeUndefined();

    expect(state.exitCodes).toEqual([1]);
  });

  it('aborts active provider requests even when the scheduler never settles', async () => {
    vi.useFakeTimers();
    const { registry, state } = createRegistry();
    const { container, abortActive } = createContainerFixture({ stopHangs: true });

    void shutdownGracefully(container, registry);

    expect(abortActive).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5000);
    expect(state.exitCodes).toEqual([1]);
  });
});
