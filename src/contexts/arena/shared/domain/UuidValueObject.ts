import { InvalidArgumentError } from './InvalidArgumentError';
import { RequiredStringValueObject } from './RequiredStringValueObject';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export abstract class UuidValueObject extends RequiredStringValueObject {
  protected constructor(value: string) {
    super(value);
    if (!UUID_PATTERN.test(this.value)) {
      throw new InvalidArgumentError(`${new.target.name} must be a valid UUID`);
    }
  }
}
