import { InvalidArgumentError } from '../../../shared/domain/InvalidArgumentError';
import { SseEventMapper } from './SseEventMapper';

export interface SseClient {
  send(frame: string): void;
  close(): void;
}

export class SseHub {
  private readonly subscribers = new Map<string, Set<SseClient>>();
  private readonly heartbeats = new Map<string, ReturnType<typeof setInterval>>();

  constructor(private readonly heartbeatIntervalMs: number = 15000) {
    if (!Number.isInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 1) {
      throw new InvalidArgumentError('sseHeartbeatIntervalMs must be a positive integer');
    }
  }

  subscribe(benchmarkId: string, client: SseClient): void {
    let clients = this.subscribers.get(benchmarkId);
    if (clients === undefined) {
      clients = new Set();
      this.subscribers.set(benchmarkId, clients);
    }
    clients.add(client);
    this.ensureHeartbeat(benchmarkId);
  }

  unsubscribe(benchmarkId: string, client: SseClient): void {
    const clients = this.subscribers.get(benchmarkId);
    if (clients === undefined) {
      return;
    }
    clients.delete(client);
    if (clients.size === 0) {
      this.subscribers.delete(benchmarkId);
      this.stopHeartbeat(benchmarkId);
    }
  }

  broadcast(benchmarkId: string, frame: string): void {
    for (const client of [...(this.subscribers.get(benchmarkId) ?? [])]) {
      try {
        client.send(frame);
      } catch {
        this.unsubscribe(benchmarkId, client);
        try {
          client.close();
        } catch {
          // The client transport is already gone; dropping it is enough.
        }
      }
    }
  }

  closeBenchmark(benchmarkId: string): void {
    for (const client of [...(this.subscribers.get(benchmarkId) ?? [])]) {
      try {
        client.close();
      } catch {
        // Closing a dead transport must not prevent closing the remaining ones.
      }
    }
    this.subscribers.delete(benchmarkId);
    this.stopHeartbeat(benchmarkId);
  }

  subscriberCount(benchmarkId: string): number {
    return this.subscribers.get(benchmarkId)?.size ?? 0;
  }

  private ensureHeartbeat(benchmarkId: string): void {
    if (this.heartbeats.has(benchmarkId)) {
      return;
    }
    this.heartbeats.set(
      benchmarkId,
      setInterval(() => {
        this.broadcast(benchmarkId, SseEventMapper.toWire(SseEventMapper.heartbeat()));
      }, this.heartbeatIntervalMs),
    );
  }

  private stopHeartbeat(benchmarkId: string): void {
    const heartbeat = this.heartbeats.get(benchmarkId);
    if (heartbeat !== undefined) {
      clearInterval(heartbeat);
      this.heartbeats.delete(benchmarkId);
    }
  }
}
