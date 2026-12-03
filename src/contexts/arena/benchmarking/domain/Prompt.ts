import { StringValueObject } from '../../shared/domain/StringValueObject';
import { InvalidPrompt } from './InvalidPrompt';

export const PROMPT_MAX_CHARS = 32000;

export class Prompt extends StringValueObject {
  private constructor(value: string) {
    super(value);
  }

  static fromValue(value: string): Prompt {
    if (value.trim().length === 0) {
      throw new InvalidPrompt('it must not be empty');
    }
    if (value.length > PROMPT_MAX_CHARS) {
      throw new InvalidPrompt(`it must not exceed ${PROMPT_MAX_CHARS} characters`);
    }
    return new Prompt(value);
  }
}
