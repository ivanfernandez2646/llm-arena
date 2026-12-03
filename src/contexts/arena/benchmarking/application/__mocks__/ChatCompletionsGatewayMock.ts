import type {
  ChatCompletionsGateway,
  ChatCompletionsRequest,
  StreamResult,
} from '../../domain/ChatCompletionsGateway';

export class ChatCompletionsGatewayMock implements ChatCompletionsGateway {
  readonly requests: ChatCompletionsRequest[] = [];
  private readonly responses: StreamResult[] = [];
  private readonly thrown: unknown[] = [];
  private index = 0;
  private throwIndex = 0;

  willReturn(...results: StreamResult[]): this {
    this.responses.push(...results);
    return this;
  }

  willThrow(...errors: unknown[]): this {
    this.thrown.push(...errors);
    return this;
  }

  async execute(request: ChatCompletionsRequest): Promise<StreamResult> {
    this.requests.push(request);
    if (this.throwIndex < this.thrown.length) {
      throw this.thrown[this.throwIndex++];
    }
    const response = this.responses[this.index] ?? null;
    this.index += 1;
    if (response === null) {
      throw new Error('ChatCompletionsGatewayMock has no scripted response for this call');
    }
    return response;
  }
}
