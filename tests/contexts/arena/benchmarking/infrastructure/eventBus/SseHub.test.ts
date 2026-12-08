import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SseHub, type SseClient } from '../../../../../../src/contexts/arena/benchmarking/infrastructure/eventBus/SseHub';

class FakeClient implements SseClient {
  readonly frames: string[] = [];
  readonly closed: string[] = [];
  throwOnSend = false;

  constructor(private readonly name: string) {}

  send(frame: string): void {
    if (this.throwOnSend) {
      throw new Error(`${this.name} transport is broken`);
    }
    this.frames.push(frame);
  }

  close(): void {
    this.closed.push('closed');
  }
}

describe('SseHub', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('broadcasts only to the benchmark subscribers', () => {
    const hub = new SseHub(15000);
    const first = new FakeClient('first');
    const second = new FakeClient('second');
    const other = new FakeClient('other');
    hub.subscribe('b1', first);
    hub.subscribe('b1', second);
    hub.subscribe('b2', other);

    hub.broadcast('b1', 'event: result.updated\ndata: {}\n\n');

    expect(first.frames).toHaveLength(1);
    expect(second.frames).toHaveLength(1);
    expect(other.frames).toHaveLength(0);
  });

  it('drops a failing client without touching the others', () => {
    const hub = new SseHub(15000);
    const broken = new FakeClient('broken');
    const healthy = new FakeClient('healthy');
    hub.subscribe('b1', broken);
    hub.subscribe('b1', healthy);
    broken.throwOnSend = true;

    hub.broadcast('b1', 'event: result.updated\ndata: {}\n\n');

    expect(broken.closed).toEqual(['closed']);
    expect(healthy.frames).toHaveLength(1);
    expect(hub.subscriberCount('b1')).toBe(1);
  });

  it('sends heartbeat keepalives at the configured interval without domain data', () => {
    const hub = new SseHub(50);
    const client = new FakeClient('client');
    hub.subscribe('b1', client);

    vi.advanceTimersByTime(120);

    expect(client.frames.filter((frame) => frame.includes('event: heartbeat'))).toHaveLength(2);
    for (const frame of client.frames.filter((frame) => frame.includes('heartbeat'))) {
      expect(frame).toBe('event: heartbeat\ndata: {}\n\n');
    }
  });

  it('stops the heartbeat when the last subscriber leaves', () => {
    const hub = new SseHub(50);
    const client = new FakeClient('client');
    hub.subscribe('b1', client);
    hub.unsubscribe('b1', client);

    vi.advanceTimersByTime(500);

    expect(client.frames).toHaveLength(0);
  });

  it('closes every benchmark subscriber on clean completion', () => {
    const hub = new SseHub(50);
    const first = new FakeClient('first');
    const second = new FakeClient('second');
    hub.subscribe('b1', first);
    hub.subscribe('b1', second);

    hub.closeBenchmark('b1');
    vi.advanceTimersByTime(500);

    expect(first.closed).toEqual(['closed']);
    expect(second.closed).toEqual(['closed']);
    expect(hub.subscriberCount('b1')).toBe(0);
    expect(first.frames).toHaveLength(0);
    expect(second.frames).toHaveLength(0);
  });

  it('tolerates closing an empty or unknown benchmark', () => {
    const hub = new SseHub(15000);
    expect(() => hub.closeBenchmark('unknown')).not.toThrow();
    expect(hub.subscriberCount('unknown')).toBe(0);
  });

  it('rejects a non-positive heartbeat interval', () => {
    expect(() => new SseHub(0)).toThrow();
    expect(() => new SseHub(-1)).toThrow();
  });
});
