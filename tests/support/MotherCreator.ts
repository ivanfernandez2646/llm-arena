import { faker } from '@faker-js/faker';

/**
 * Single shared entry point for random test data. Mothers delegate here instead of
 * hard-coding values, so fixtures avoid pinned data while staying valid domain inputs.
 * Mothers decide which fields may be randomized; constraints (URL rules, env
 * identifiers, max lengths) stay in the domain value objects, which still validate.
 */
export class MotherCreator {
  static uuid(): string {
    return faker.string.uuid();
  }

  /** Short lowercase word, usable as a name-like string. */
  static word(): string {
    return faker.word.sample();
  }

  /** UTC ISO 8601 instant string with millisecond precision. */
  static isoInstant(): string {
    return faker.date.recent({ days: 30 }).toISOString();
  }

  /** Random integer in the inclusive range, usable as a canonical decimal string. */
  static number(options: { min: number; max: number }): number {
    return faker.number.int(options);
  }
}
