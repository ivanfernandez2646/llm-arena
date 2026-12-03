import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export interface CommonSettingsPrimitives {
  version: number;
  stream: boolean;
  streamOptions: { includeUsage: boolean };
  systemPrompt: string;
  temperature: number | null;
  maxOutputTokens: number | null;
  requestTimeoutMs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredBoolean(record: Record<string, unknown>, key: string, context: string): boolean {
  const value = record[key];
  if (typeof value !== 'boolean') {
    throw new InvalidArgumentError(`${context} requires a boolean ${key}`);
  }
  return value;
}

function requiredInteger(
  record: Record<string, unknown>,
  key: string,
  context: string,
  options: { min: number },
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < options.min) {
    throw new InvalidArgumentError(
      `${context} requires an integer ${key} greater than or equal to ${options.min}`,
    );
  }
  return value;
}

function optionalFiniteNumber(
  record: Record<string, unknown>,
  key: string,
  context: string,
  options: { min: number },
): number | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < options.min) {
    throw new InvalidArgumentError(
      `${context} requires null or a number greater than or equal to ${options.min} for ${key}`,
    );
  }
  return value;
}

export class CommonSettings {
  private constructor(readonly primitives: CommonSettingsPrimitives) {}

  private static solidify(primitives: CommonSettingsPrimitives): CommonSettingsPrimitives {
    return Object.freeze({
      ...primitives,
      streamOptions: Object.freeze({ ...primitives.streamOptions }),
    });
  }

  static default(): CommonSettings {
    return new CommonSettings(
      CommonSettings.solidify({
        version: 1,
        stream: true,
        streamOptions: { includeUsage: true },
        systemPrompt: '',
        temperature: null,
        maxOutputTokens: null,
        requestTimeoutMs: 120000,
      }),
    );
  }

  static fromValue(raw: unknown): CommonSettings {
    if (!isRecord(raw)) {
      throw new InvalidArgumentError('Common settings must be a JSON object');
    }
    const version = requiredInteger(raw, 'version', 'Common settings', { min: 1 });
    const stream = requiredBoolean(raw, 'stream', 'Common settings');
    const streamOptions = raw['streamOptions'];
    if (!isRecord(streamOptions)) {
      throw new InvalidArgumentError('Common settings require a streamOptions object');
    }
    const systemPrompt = raw['systemPrompt'];
    if (typeof systemPrompt !== 'string') {
      throw new InvalidArgumentError('Common settings require a string systemPrompt');
    }
    return new CommonSettings(
      CommonSettings.solidify({
        version,
        stream,
        streamOptions: {
          includeUsage: requiredBoolean(streamOptions, 'includeUsage', 'Common settings streamOptions'),
        },
        systemPrompt,
        temperature: optionalFiniteNumber(raw, 'temperature', 'Common settings', { min: 0 }),
        maxOutputTokens: optionalFiniteNumber(raw, 'maxOutputTokens', 'Common settings', { min: 1 }),
        requestTimeoutMs: requiredInteger(raw, 'requestTimeoutMs', 'Common settings', { min: 0 }),
      }),
    );
  }

  get requestTimeoutMs(): number {
    return this.primitives.requestTimeoutMs;
  }

  toJson(): string {
    return JSON.stringify(this.primitives);
  }
}
