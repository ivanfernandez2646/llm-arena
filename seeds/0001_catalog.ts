import type { Kysely } from 'kysely';

// Neutral seed set: the application starts correctly with an empty catalog.
// Catalog rows arrive with the provider/model catalog slice (spec 001); seeds never
// insert demo history and never call providers.
export async function seed(_db: Kysely<unknown>): Promise<void> {}
