import { describe, expect, it } from 'vitest';
import { ProviderApiKeyEnv } from '../../../../../src/contexts/arena/catalog/domain/ProviderApiKeyEnv';
import { ProviderBaseUrl } from '../../../../../src/contexts/arena/catalog/domain/ProviderBaseUrl';
import { ProviderName } from '../../../../../src/contexts/arena/catalog/domain/ProviderName';
import { InvalidApiKeyEnv } from '../../../../../src/contexts/arena/catalog/domain/InvalidApiKeyEnv';
import { InvalidProviderUrl } from '../../../../../src/contexts/arena/catalog/domain/InvalidProviderUrl';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('ProviderName', () => {
  it('trims surrounding whitespace', () => {
    expect(ProviderName.fromValue('  OpenRouter  ').value).toBe('OpenRouter');
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(() => ProviderName.fromValue('')).toThrow(InvalidArgumentError);
    expect(() => ProviderName.fromValue('   ')).toThrow(InvalidArgumentError);
  });

  it('rejects names longer than 120 characters', () => {
    expect(() => ProviderName.fromValue('a'.repeat(121))).toThrow(InvalidArgumentError);
    expect(ProviderName.fromValue('a'.repeat(120)).value).toHaveLength(120);
  });
});

describe('ProviderBaseUrl', () => {
  it('accepts an absolute HTTPS URL', () => {
    expect(ProviderBaseUrl.fromValue('https://openrouter.ai/api/v1').value).toBe(
      'https://openrouter.ai/api/v1',
    );
  });

  it('accepts plain HTTP only for localhost and 127.0.0.1', () => {
    expect(ProviderBaseUrl.fromValue('http://localhost:4321/v1').value).toBe(
      'http://localhost:4321/v1',
    );
    expect(ProviderBaseUrl.fromValue('http://127.0.0.1:11434/v1').value).toBe(
      'http://127.0.0.1:11434/v1',
    );
  });

  it('rejects plain HTTP for non-local hosts', () => {
    expect(() => ProviderBaseUrl.fromValue('http://example.com/v1')).toThrow(InvalidProviderUrl);
  });

  it('rejects a non-absolute URL', () => {
    expect(() => ProviderBaseUrl.fromValue('not a url')).toThrow(InvalidProviderUrl);
    expect(() => ProviderBaseUrl.fromValue('/relative/path')).toThrow(InvalidProviderUrl);
  });

  it('rejects an empty base URL', () => {
    expect(() => ProviderBaseUrl.fromValue('')).toThrow(InvalidArgumentError);
  });
});

describe('ProviderApiKeyEnv', () => {
  it('accepts an uppercase environment-variable identifier', () => {
    expect(ProviderApiKeyEnv.fromValue('OPENROUTER_API_KEY').value).toBe('OPENROUTER_API_KEY');
    expect(ProviderApiKeyEnv.fromValue('K').value).toBe('K');
  });

  it('trims surrounding whitespace before validating', () => {
    expect(ProviderApiKeyEnv.fromValue('  GEMINI_API_KEY  ').value).toBe('GEMINI_API_KEY');
  });

  it('rejects identifiers not matching the environment-variable pattern', () => {
    expect(() => ProviderApiKeyEnv.fromValue('lowercase_key')).toThrow(InvalidApiKeyEnv);
    expect(() => ProviderApiKeyEnv.fromValue('_LEADING')).toThrow(InvalidApiKeyEnv);
    expect(() => ProviderApiKeyEnv.fromValue('1ST_KEY')).toThrow(InvalidApiKeyEnv);
    expect(() => ProviderApiKeyEnv.fromValue('HAS-DASH')).toThrow(InvalidApiKeyEnv);
  });
});
