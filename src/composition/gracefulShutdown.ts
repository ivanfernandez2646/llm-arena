export interface GracefulShutdownContainer {
  attemptScheduler: { stop(): Promise<void> };
  chatCompletionsGateway: { abortActive(): void };
  close(): Promise<void>;
}

export interface ShutdownSignalRegistry {
  on(signal: 'SIGTERM' | 'SIGINT', listener: () => void): unknown;
  removeListener(signal: 'SIGTERM' | 'SIGINT', listener: () => void): unknown;
  exit(code: number): void;
}

const SHUTDOWN_TIMEOUT_MS = 5000;

export function registerGracefulShutdown(
  container: GracefulShutdownContainer,
  registry: ShutdownSignalRegistry = process,
): void {
  let shuttingDown = false;
  const listener = (): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    registry.removeListener('SIGTERM', listener);
    registry.removeListener('SIGINT', listener);
    void shutdownGracefully(container, registry);
  };
  registry.on('SIGTERM', listener);
  registry.on('SIGINT', listener);
}

export async function shutdownGracefully(
  container: GracefulShutdownContainer,
  registry: ShutdownSignalRegistry,
): Promise<void> {
  const stopped = container.attemptScheduler.stop();
  container.chatCompletionsGateway.abortActive();
  const forceExitTimer = setTimeout(() => registry.exit(1), SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref?.();
  try {
    await stopped;
    await container.close();
    registry.exit(0);
  } catch {
    registry.exit(1);
  } finally {
    clearTimeout(forceExitTimer);
  }
}
