import { z } from 'zod';
import packageJson from '../../../../../../package.json';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  readonly databasePath: string;
  readonly host: string;
  readonly port: number;
  readonly logLevel: LogLevel;
  readonly appVersion: string;
  readonly dispatchConcurrency: number;
  readonly sseHeartbeatMs: number;
}

export class InvalidConfigError extends Error {
  constructor(variableName: string, reason: string) {
    super(`Invalid configuration: ${variableName} ${reason}`);
    this.name = 'InvalidConfigError';
  }
}

function buildSchema(defaultAppVersion: string) {
  return z.object({
    DATABASE_PATH: z.string().min(1).default('./data/llm-arena.sqlite'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4321),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    APP_VERSION: z.string().min(1).default(defaultAppVersion),
    DISPATCH_CONCURRENCY: z.coerce.number().int().min(1).default(4),
    SSE_HEARTBEAT_MS: z.coerce.number().int().min(1).default(15000),
  });
}

function toConfig(variables: {
  DATABASE_PATH: string;
  HOST: string;
  PORT: number;
  LOG_LEVEL: LogLevel;
  APP_VERSION: string;
  DISPATCH_CONCURRENCY: number;
  SSE_HEARTBEAT_MS: number;
}): Config {
  return Object.freeze({
    databasePath: variables.DATABASE_PATH,
    host: variables.HOST,
    port: variables.PORT,
    logLevel: variables.LOG_LEVEL,
    appVersion: variables.APP_VERSION,
    dispatchConcurrency: variables.DISPATCH_CONCURRENCY,
    sseHeartbeatMs: variables.SSE_HEARTBEAT_MS,
  });
}

export function loadConfig(
  environment: Record<string, string | undefined> = process.env,
  defaultAppVersion: string = packageJson.version,
): Config {
  try {
    const parsed = buildSchema(defaultAppVersion).parse({
      DATABASE_PATH: environment['DATABASE_PATH'],
      HOST: environment['HOST'],
      PORT: environment['PORT'],
      LOG_LEVEL: environment['LOG_LEVEL'],
      APP_VERSION: environment['APP_VERSION'],
      DISPATCH_CONCURRENCY: environment['DISPATCH_CONCURRENCY'],
      SSE_HEARTBEAT_MS: environment['SSE_HEARTBEAT_MS'],
    });
    return toConfig(parsed);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      if (issue) {
        const variable = String(issue.path[0] ?? 'UNKNOWN');
        const reason = issue.code === 'invalid_type' ? 'has an invalid value' : 'is invalid';
        console.error(JSON.stringify({ level: 'error', message: 'invalid configuration', variable }));
        throw new InvalidConfigError(variable, reason);
      }
    }
    throw error;
  }
}
