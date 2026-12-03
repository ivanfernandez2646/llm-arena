import type { ChatCompletionsRequest } from '../../../domain/ChatCompletionsGateway';

export interface OpenAiRequestMapping {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export class OpenAiRequestMapper {
  static map(request: ChatCompletionsRequest, secret: string, appVersion: string): OpenAiRequestMapping {
    const url = `${request.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'User-Agent': `llm-arena/${appVersion}`,
    };
    if (request.sendSessionHeader) {
      headers['x-opencode-session'] = request.benchmarkId;
    }
    const body = JSON.stringify({
      model: request.model,
      messages: [{ role: 'user', content: request.prompt }],
      stream: true,
      stream_options: { include_usage: true },
    });
    return { url, headers, body };
  }
}
