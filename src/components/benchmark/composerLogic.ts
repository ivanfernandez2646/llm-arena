export interface ComposerFieldErrors {
  prompt?: string;
  modelId?: string;
}

export function validateComposer(prompt: string, modelId: string): ComposerFieldErrors {
  const errors: ComposerFieldErrors = {};
  if (prompt.trim().length === 0) {
    errors.prompt = 'The prompt must not be empty';
  }
  if (modelId.length === 0) {
    errors.modelId = 'Select one model to benchmark';
  }
  return errors;
}

export function canSubmit(state: {
  prompt: string;
  modelId: string;
  submitting: boolean;
}): boolean {
  return !state.submitting && state.prompt.trim().length > 0 && state.modelId.length > 0;
}
