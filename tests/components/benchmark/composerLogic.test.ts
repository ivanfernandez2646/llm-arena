import { describe, expect, it } from 'vitest';
import { canSubmit, validateComposer } from '../../../src/components/benchmark/composerLogic';

describe('validateComposer', () => {
  it('accepts a prompt and a selected model without errors', () => {
    expect(validateComposer('Explain streaming', 'm-1')).toEqual({});
  });

  it('rejects an empty or whitespace-only prompt at the prompt field', () => {
    expect(validateComposer('', 'm-1').prompt).toBeTruthy();
    expect(validateComposer('   ', 'm-1').prompt).toBeTruthy();
    expect(validateComposer('', 'm-1').modelId).toBeUndefined();
  });

  it('rejects a missing model selection at the model field', () => {
    expect(validateComposer('Explain streaming', '').modelId).toBeTruthy();
    expect(validateComposer('Explain streaming', '').prompt).toBeUndefined();
  });

  it('reports both fields when both are missing', () => {
    const errors = validateComposer('  ', '');
    expect(errors.prompt).toBeTruthy();
    expect(errors.modelId).toBeTruthy();
  });
});

describe('canSubmit', () => {
  it('disables submission without a prompt or a model', () => {
    expect(canSubmit({ prompt: '', modelId: 'm-1', submitting: false })).toBe(false);
    expect(canSubmit({ prompt: '   ', modelId: 'm-1', submitting: false })).toBe(false);
    expect(canSubmit({ prompt: 'p', modelId: '', submitting: false })).toBe(false);
  });

  it('disables submission while a request is in flight, preventing duplicates', () => {
    expect(canSubmit({ prompt: 'p', modelId: 'm-1', submitting: true })).toBe(false);
  });

  it('enables submission for a valid idle state', () => {
    expect(canSubmit({ prompt: 'p', modelId: 'm-1', submitting: false })).toBe(true);
  });
});
