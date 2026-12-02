import { describe, expect, it } from 'vitest';
import { ModelDisplayName } from '../../../../../src/contexts/arena/catalog/domain/ModelDisplayName';
import { ExternalModelId } from '../../../../../src/contexts/arena/catalog/domain/ExternalModelId';
import { ModelId } from '../../../../../src/contexts/arena/catalog/domain/ModelId';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';

describe('ModelId', () => {
  it('accepts a valid UUID', () => {
    const id = ModelId.fromValue('0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01');
    expect(id.value).toBe('0d4d5567-e5c4-4b1e-9d84-6b6a2f8b1a01');
  });

  it('rejects a non-UUID value', () => {
    expect(() => ModelId.fromValue('not-a-uuid')).toThrow(InvalidArgumentError);
  });
});

describe('ModelDisplayName', () => {
  it('trims surrounding whitespace', () => {
    expect(ModelDisplayName.fromValue('  GPT mini  ').value).toBe('GPT mini');
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(() => ModelDisplayName.fromValue('   ')).toThrow(InvalidArgumentError);
    expect(() => ModelDisplayName.fromValue('')).toThrow(InvalidArgumentError);
  });

  it('rejects a name longer than 120 characters', () => {
    expect(() => ModelDisplayName.fromValue('a'.repeat(121))).toThrow(InvalidArgumentError);
    expect(ModelDisplayName.fromValue('a'.repeat(120)).value).toHaveLength(120);
  });
});

describe('ExternalModelId', () => {
  it('trims surrounding whitespace and keeps the value exactly as entered', () => {
    expect(ExternalModelId.fromValue('  openai/gpt-5-mini  ').value).toBe('openai/gpt-5-mini');
  });

  it('rejects an empty or whitespace-only identifier', () => {
    expect(() => ExternalModelId.fromValue('')).toThrow(InvalidArgumentError);
    expect(() => ExternalModelId.fromValue('   ')).toThrow(InvalidArgumentError);
  });
});
