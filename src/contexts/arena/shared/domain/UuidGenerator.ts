// Identifier-generation boundary (docs/testing.md §3): injected instead of calling
// crypto.randomUUID() directly from use cases.
export interface UuidGenerator {
  generate(): string;
}
