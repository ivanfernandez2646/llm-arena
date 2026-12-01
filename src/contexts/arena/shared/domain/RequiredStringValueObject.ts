import { InvalidArgumentError } from './InvalidArgumentError';
import { StringValueObject } from './StringValueObject';

export abstract class RequiredStringValueObject extends StringValueObject {
  protected constructor(value: string) {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new InvalidArgumentError(`${new.target.name} must not be empty`);
    }
    super(trimmed);
  }
}
