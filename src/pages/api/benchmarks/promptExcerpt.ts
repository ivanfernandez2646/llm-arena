export const PROMPT_EXCERPT_MAX_CHARS = 140;

export function toPromptExcerpt(prompt: string): string {
  if (prompt.length <= PROMPT_EXCERPT_MAX_CHARS) {
    return prompt;
  }
  return `${prompt.slice(0, PROMPT_EXCERPT_MAX_CHARS - 1)}…`;
}
