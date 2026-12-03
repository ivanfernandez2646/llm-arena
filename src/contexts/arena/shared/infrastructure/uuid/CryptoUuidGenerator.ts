import type { UuidGenerator } from '../../domain/UuidGenerator';

export class CryptoUuidGenerator implements UuidGenerator {
  generate(): string {
    return crypto.randomUUID();
  }
}
