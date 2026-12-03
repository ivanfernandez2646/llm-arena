import { describe, expect, it } from 'vitest';
import { BenchmarkId } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkId';
import { BenchmarkResultId } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkResultId';
import { Prompt, PROMPT_MAX_CHARS } from '../../../../../src/contexts/arena/benchmarking/domain/Prompt';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';
import { InvalidPrompt } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidPrompt';
import { MotherCreator } from '../../../../support/MotherCreator';

describe('BenchmarkId and BenchmarkResultId', () => {
  it('accepts valid UUIDs and rejects anything else', () => {
    const uuid = MotherCreator.uuid();
    expect(BenchmarkId.fromValue(uuid).value).toBe(uuid);
    expect(BenchmarkResultId.fromValue(uuid).value).toBe(uuid);
    expect(() => BenchmarkId.fromValue('not-a-uuid')).toThrow(InvalidArgumentError);
    expect(() => BenchmarkResultId.fromValue('')).toThrow(InvalidArgumentError);
  });
});

describe('Prompt', () => {
  it('preserves the original content, including surrounding whitespace', () => {
    const prompt = Prompt.fromValue('  Hello world  ');
    expect(prompt.value).toBe('  Hello world  ');
  });

  it('rejects whitespace-only prompts', () => {
    for (const empty of ['', '   ', '\n\t ']) {
      expect(() => Prompt.fromValue(empty)).toThrow(InvalidPrompt);
    }
  });

  it('accepts a prompt at the PROMPT_MAX_CHARS bound and rejects one past it', () => {
    const atLimit = 'a'.repeat(PROMPT_MAX_CHARS);
    expect(Prompt.fromValue(atLimit).value).toBe(atLimit);
    expect(() => Prompt.fromValue('a'.repeat(PROMPT_MAX_CHARS + 1))).toThrow(InvalidPrompt);
  });

  it('counts characters, not trimmed content, for the limit', () => {
    expect(() => Prompt.fromValue(`  ${'b'.repeat(PROMPT_MAX_CHARS + 1)}  `)).toThrow(InvalidPrompt);
  });
});
