import { describe, expect, it } from 'vitest';
import {
  MAX_PROMPT_LENGTH,
  validateComposer,
} from '../../../../src/ui/screens/composer/composerValidation';

describe('composer validation', () => {
  it('rejects an empty or whitespace-only prompt', () => {
    expect(validateComposer('', 1).promptError).toBe('Enter a prompt to compare.');
    expect(validateComposer('   ', 1).promptError).toBe('Enter a prompt to compare.');
  });

  it('rejects a prompt over the maximum length', () => {
    const tooLong = 'a'.repeat(MAX_PROMPT_LENGTH + 1);
    expect(validateComposer(tooLong, 1).promptError).toBe(
      `Prompts can be at most ${MAX_PROMPT_LENGTH} characters.`,
    );
  });

  it('rejects submitting without models', () => {
    expect(validateComposer('Compare this.', 0).modelError).toBe('Select at least one active model.');
  });

  it('accepts a valid prompt with at least one model', () => {
    const validation = validateComposer('Compare this.', 2);
    expect(validation.promptError).toBeNull();
    expect(validation.modelError).toBeNull();
  });

  it('counts trimmed-empty prompts as empty', () => {
    expect(validateComposer('\n\t', 1).promptError).toBe('Enter a prompt to compare.');
  });
});
