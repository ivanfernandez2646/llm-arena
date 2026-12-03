import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export const USAGE_SOURCES = ['provider_reported', 'none'] as const;
export type UsageSource = (typeof USAGE_SOURCES)[number];

export interface TokenUsagePrimitives {
  inputTokens: number | null;
  outputTokens: number | null;
  source: UsageSource;
}

export class TokenUsage {
  private constructor(readonly primitives: TokenUsagePrimitives) {}

  static fromPrimitives(primitives: TokenUsagePrimitives): TokenUsage {
    const { inputTokens, outputTokens, source } = primitives;
    if (source !== 'provider_reported' && source !== 'none') {
      throw new InvalidArgumentError(`"${String(source)}" is not a valid usage source`);
    }
    if (inputTokens !== null && (!Number.isInteger(inputTokens) || inputTokens < 0)) {
      throw new InvalidArgumentError('Input tokens must be null or a non-negative integer');
    }
    if (outputTokens !== null && (!Number.isInteger(outputTokens) || outputTokens < 0)) {
      throw new InvalidArgumentError('Output tokens must be null or a non-negative integer');
    }
    return new TokenUsage({ inputTokens, outputTokens, source });
  }

  static reported(inputTokens: number | null, outputTokens: number | null): TokenUsage {
    return TokenUsage.fromPrimitives({
      inputTokens,
      outputTokens,
      source: inputTokens === null && outputTokens === null ? 'none' : 'provider_reported',
    });
  }

  get inputTokens(): number | null {
    return this.primitives.inputTokens;
  }

  get outputTokens(): number | null {
    return this.primitives.outputTokens;
  }

  get source(): UsageSource {
    return this.primitives.source;
  }
}
