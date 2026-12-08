import type { Clock } from '../../../../shared/domain/Clock';
import { MetricsCalculator } from '../../../domain/MetricsCalculator';
import type {
  ChatCompletionsGateway,
  ChatCompletionsRequest,
  GatewayStreamFailure,
  GatewayStreamSuccess,
  StreamResult,
} from '../../../domain/ChatCompletionsGateway';
import { OpenAiRequestMapper } from './OpenAiRequestMapper';
import { ProviderErrorMapper, type MappedProviderError } from './ProviderErrorMapper';
import { SseStreamParser } from './SseStreamParser';

export interface OpenAiChatCompletionsGatewayDependencies {
  clock: Clock;
  appVersion: string;
  environment?: Record<string, string | undefined>;
}

export class OpenAiChatCompletionsGateway implements ChatCompletionsGateway {
  private readonly environment: Record<string, string | undefined>;
  private readonly activeControllers = new Set<AbortController>();

  constructor(private readonly dependencies: OpenAiChatCompletionsGatewayDependencies) {
    this.environment = dependencies.environment ?? process.env;
  }

  abortActive(): void {
    for (const controller of [...this.activeControllers]) {
      controller.abort();
    }
  }

  async execute(request: ChatCompletionsRequest): Promise<StreamResult> {
    const secret = this.environment[request.apiKeyEnv];
    if (typeof secret !== 'string' || secret.trim().length === 0) {
      return {
        ok: false,
        category: 'configuration',
        message: `No credential is configured for ${request.apiKeyEnv}`,
        httpStatus: null,
        requestId: null,
        text: null,
        ttftMs: null,
        totalMs: null,
        usage: null,
        providerCost: null,
      };
    }

    const clock = this.dependencies.clock;
    const t0 = clock.monotonicMs();
    const mapped = OpenAiRequestMapper.map(request, secret, this.dependencies.appVersion);
    const controller = new AbortController();
    this.activeControllers.add(controller);
    const abortTimer = setTimeout(() => controller.abort(), request.timeoutMs);
    let text = '';
    let firstTextAtMs: number | null = null;
    const parser = new SseStreamParser({
      defaultCostUnit: request.providerCostUnit,
      onTextDelta: (delta) => {
        if (firstTextAtMs === null) {
          firstTextAtMs = clock.monotonicMs();
        }
        text += delta;
        request.onProgress?.(text);
      },
    });
    try {
      const response = await fetch(mapped.url, {
        method: 'POST',
        headers: mapped.headers,
        body: mapped.body,
        signal: controller.signal,
      });
      if (!response.ok) {
        const bodyText = await readBodySafely(response);
        return this.failureWith(text, firstTextAtMs, t0, ProviderErrorMapper.fromHttp(response.status, bodyText, response.headers), parser.usage, parser.providerCost);
      }
      if (response.body === null) {
        return this.invalidStreamFailure(text, firstTextAtMs, t0, 'The provider returned a response without a stream');
      }

      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (value !== undefined) {
          parser.push(value);
        }
        if (parser.sawDoneMarker || done) {
          break;
        }
      }
      try {
        await reader.cancel();
      } catch {
        // The connection may already be closed; nothing left to release.
      }
      if (!parser.sawDoneMarker) {
        return this.invalidStreamFailure(text, firstTextAtMs, t0, 'The provider stream ended without a terminal marker');
      }
      parser.finish();
      const endedAtMs = clock.monotonicMs();
      return this.success(text, firstTextAtMs, t0, endedAtMs, parser.usage, parser.providerCost);
    } catch (error) {
      const mappedError = ProviderErrorMapper.fromTransport(error);
      const endedAtMs = clock.monotonicMs();
      return {
        ok: false,
        category: mappedError.category,
        message: mappedError.message,
        httpStatus: mappedError.httpStatus,
        requestId: mappedError.requestId,
        text: text.length > 0 ? text : null,
        ttftMs: MetricsCalculator.calculateTtft(t0, firstTextAtMs),
        totalMs: MetricsCalculator.calculateTotalTime(t0, endedAtMs),
        usage: parser.usage,
        providerCost: parser.providerCost,
      };
    } finally {
      clearTimeout(abortTimer);
      this.activeControllers.delete(controller);
    }
  }

  private success(
    text: string,
    firstTextAtMs: number | null,
    t0: number,
    endedAtMs: number,
    usage: SseStreamParser['usage'],
    providerCost: SseStreamParser['providerCost'],
  ): GatewayStreamSuccess {
    return {
      ok: true,
      text: text.length > 0 ? text : null,
      ttftMs: MetricsCalculator.calculateTtft(t0, firstTextAtMs),
      totalMs: MetricsCalculator.calculateTotalTime(t0, endedAtMs),
      firstTextAtMs,
      endedAtMs,
      usage: usage === null ? null : { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
      providerCost,
    };
  }

  private invalidStreamFailure(
    text: string,
    firstTextAtMs: number | null,
    t0: number,
    reason: string,
  ): GatewayStreamFailure {
    const totalMs = MetricsCalculator.calculateTotalTime(t0, this.dependencies.clock.monotonicMs());
    return {
      ok: false,
      category: 'invalid_response',
      message: reason,
      httpStatus: null,
      requestId: null,
      text: text.length > 0 ? text : null,
      ttftMs: MetricsCalculator.calculateTtft(t0, firstTextAtMs),
      totalMs,
      usage: null,
      providerCost: null,
    };
  }

  private failureWith(
    text: string,
    firstTextAtMs: number | null,
    t0: number,
    mappedError: MappedProviderError,
    usage: SseStreamParser['usage'],
    providerCost: SseStreamParser['providerCost'],
  ): GatewayStreamFailure {
    const totalMs = MetricsCalculator.calculateTotalTime(t0, this.dependencies.clock.monotonicMs());
    return {
      ok: false,
      category: mappedError.category,
      message: mappedError.message,
      httpStatus: mappedError.httpStatus,
      requestId: mappedError.requestId,
      text: text.length > 0 ? text : null,
      ttftMs: MetricsCalculator.calculateTtft(t0, firstTextAtMs),
      totalMs,
      usage,
      providerCost,
    };
  }
}

async function readBodySafely(response: Response): Promise<string | null> {
  try {
    return await response.text();
  } catch {
    return null;
  }
}
