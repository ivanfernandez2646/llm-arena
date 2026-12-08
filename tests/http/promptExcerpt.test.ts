import { describe, expect, it } from 'vitest';
import {
  PROMPT_EXCERPT_MAX_CHARS,
  toPromptExcerpt,
} from '../../src/pages/api/benchmarks/promptExcerpt';

describe('toPromptExcerpt', () => {
  it('keeps a short prompt unchanged', () => {
    const prompt = 'Compare the answers of two models';

    expect(toPromptExcerpt(prompt)).toBe(prompt);
  });

  it('keeps a prompt that exactly reaches the bound unchanged', () => {
    const prompt = 'x'.repeat(PROMPT_EXCERPT_MAX_CHARS);

    expect(toPromptExcerpt(prompt)).toBe(prompt);
  });

  it('bounds an overlong prompt with a trailing ellipsis inside the limit', () => {
    const prompt = 'a'.repeat(1000);

    const excerpt = toPromptExcerpt(prompt);

    expect(excerpt.length).toBe(PROMPT_EXCERPT_MAX_CHARS);
    expect(excerpt.endsWith('…')).toBe(true);
    expect(excerpt.startsWith('aaaa')).toBe(true);
  });
});
