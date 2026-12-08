import type { APIRoute } from 'astro';
import { getContainer } from '../../../../composition/container';
import { benchmarkDomainErrorResponse, errorResponse } from '../errorResponse';
import { toBenchmarkResource } from '../benchmarkResource';
import { SseEventMapper } from '../../../../contexts/arena/benchmarking/infrastructure/eventBus/SseEventMapper';
import type { SseClient } from '../../../../contexts/arena/benchmarking/infrastructure/eventBus/SseHub';

export const GET: APIRoute = async ({ params }) => {
  const id = params['id'];
  if (typeof id !== 'string' || id.length === 0) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Benchmark ID is required');
  }

  const container = await getContainer();
  try {
    await container.benchmarkFinder.execute(id);
  } catch (error) {
    return benchmarkDomainErrorResponse(error);
  }

  const hub = container.sseHub;
  const encoder = new TextEncoder();
  let client: SseClient | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const buffered: string[] = [];
      let buffering = true;
      let closed = false;
      const enqueue = (frame: string): void => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(frame));
        } catch {
          closed = true;
        }
      };
      client = {
        send: (frame) => {
          if (buffering) {
            buffered.push(frame);
            return;
          }
          enqueue(frame);
        },
        close: () => {
          closed = true;
          try {
            controller.close();
          } catch {
            // The controller may already be closed by a concurrent completion.
          }
        },
      };
      hub.subscribe(id, client);

      try {
        const benchmark = await container.benchmarkFinder.execute(id);
        enqueue(SseEventMapper.toWire(SseEventMapper.benchmarkSnapshot(toBenchmarkResource(benchmark))));
        buffering = false;
        for (const frame of buffered.splice(0)) {
          enqueue(frame);
        }
      } catch {
        // The benchmark disappeared while connecting: drop the subscriber and end the stream.
        if (client !== null) {
          hub.unsubscribe(id, client);
          client.close();
        }
      }
    },
    cancel() {
      if (client !== null) {
        hub.unsubscribe(id, client);
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
};
