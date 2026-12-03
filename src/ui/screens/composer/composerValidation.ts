export const MAX_PROMPT_LENGTH = 4000;

export interface ComposerValidation {
  promptError: string | null;
  modelError: string | null;
}

export function validateComposer(prompt: string, selectedModelCount: number): ComposerValidation {
  let promptError: string | null = null;
  if (prompt.trim().length === 0) promptError = 'Enter a prompt to compare.';
  else if (prompt.length > MAX_PROMPT_LENGTH) promptError = `Prompts can be at most ${MAX_PROMPT_LENGTH} characters.`;

  return {
    promptError,
    modelError: selectedModelCount === 0 ? 'Select at least one active model.' : null,
  };
}
