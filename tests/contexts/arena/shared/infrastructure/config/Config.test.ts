import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidConfigError, loadConfig } from '../../../../../../src/contexts/arena/shared/infrastructure/config/Config';

const CONSOLE_ERROR = vi.spyOn(console, 'error').mockImplementation(() => {});

afterEach(() => {
  CONSOLE_ERROR.mockClear();
});

describe('loadConfig', () => {
  it('applies defaults when variables are absent', () => {
    const config = loadConfig({}, '0.1.0');
    expect(config).toEqual({
      databasePath: './data/llm-arena.sqlite',
      host: '127.0.0.1',
      port: 4321,
      logLevel: 'info',
      appVersion: '0.1.0',
      dispatchConcurrency: 4,
      sseHeartbeatMs: 15000,
    });
  });

  it('reads valid environment values', () => {
    const config = loadConfig(
      {
        DATABASE_PATH: '/tmp/arena.sqlite',
        HOST: '0.0.0.0',
        PORT: '8080',
        LOG_LEVEL: 'debug',
        APP_VERSION: '9.9.9',
        DISPATCH_CONCURRENCY: '7',
        SSE_HEARTBEAT_MS: '250',
      },
      '0.1.0',
    );
    expect(config).toEqual({
      databasePath: '/tmp/arena.sqlite',
      host: '0.0.0.0',
      port: 8080,
      logLevel: 'debug',
      appVersion: '9.9.9',
      dispatchConcurrency: 7,
      sseHeartbeatMs: 250,
    });
  });

  it('aborts on a non-positive or non-integer DISPATCH_CONCURRENCY without echoing the value', () => {
    expect(() => loadConfig({ DISPATCH_CONCURRENCY: '0' }, '0.1.0')).toThrow(InvalidConfigError);
    const logged = String(CONSOLE_ERROR.mock.calls[0]?.[0]);
    expect(logged).toContain('DISPATCH_CONCURRENCY');
    expect(logged).not.toContain('0');
  });

  it('aborts on an invalid PORT without echoing the value', () => {
    expect(() => loadConfig({ PORT: '99999' }, '0.1.0')).toThrow(InvalidConfigError);
    expect(CONSOLE_ERROR).toHaveBeenCalledWith(
      expect.stringContaining('PORT'),
    );
    const logged = String(CONSOLE_ERROR.mock.calls[0]?.[0]);
    expect(logged).not.toContain('99999');
  });

  it('aborts on an invalid LOG_LEVEL without echoing the value', () => {
    expect(() => loadConfig({ LOG_LEVEL: 'verbose' }, '0.1.0')).toThrow(InvalidConfigError);
    const logged = String(CONSOLE_ERROR.mock.calls[0]?.[0]);
    expect(logged).toContain('LOG_LEVEL');
    expect(logged).not.toContain('verbose');
  });

  it('aborts on a non-integer PORT without echoing the value', () => {
    expect(() => loadConfig({ PORT: 'not-a-number' }, '0.1.0')).toThrow(InvalidConfigError);
    const logged = String(CONSOLE_ERROR.mock.calls[0]?.[0]);
    expect(logged).not.toContain('not-a-number');
  });

  it('rejects an empty DATABASE_PATH', () => {
    expect(() => loadConfig({ DATABASE_PATH: '' }, '0.1.0')).toThrow(InvalidConfigError);
  });
});
