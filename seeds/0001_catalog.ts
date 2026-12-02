import type { Kysely } from 'kysely';
import type { Database } from '../src/contexts/arena/shared/infrastructure/persistence/sqlite/Database';

// Provider rows from docs/providers.md §5. Fixed UUIDs so repeated runs collide on
// the primary key instead of duplicating rows. ON CONFLICT DO NOTHING: seeds never
// overwrite operator edits (docs/persistence.md §7). Only the api_key_env *name* is
// stored; no credential value is ever seeded, read or logged.
const PROVIDER_ROWS = [
  {
    id: '9a2c1c3e-5b0e-4a1f-8d2a-3b1c0001a001',
    name: 'OpenCode Console',
    base_url: 'https://opencode.ai/inference/openai/v1',
    protocol: 'openai_chat_completions',
    api_key_env: 'OPENCODE_API_KEY',
    send_session_header: 0,
    active: 1,
    created_at: '2026-12-02T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  },
  {
    id: '9a2c1c3e-5b0e-4a1f-8d2a-3b1c0001a002',
    name: 'OpenCode Go',
    base_url: 'https://opencode.ai/inference/go/openai/v1',
    protocol: 'openai_chat_completions',
    api_key_env: 'OPENCODE_API_KEY',
    send_session_header: 1,
    active: 1,
    created_at: '2026-12-02T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  },
  {
    id: '9a2c1c3e-5b0e-4a1f-8d2a-3b1c0001a003',
    name: 'Google AI Studio',
    base_url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    protocol: 'openai_chat_completions',
    api_key_env: 'GEMINI_API_KEY',
    send_session_header: 0,
    active: 1,
    created_at: '2026-12-02T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  },
  {
    id: '9a2c1c3e-5b0e-4a1f-8d2a-3b1c0001a004',
    name: 'OpenRouter',
    base_url: 'https://openrouter.ai/api/v1',
    protocol: 'openai_chat_completions',
    api_key_env: 'OPENROUTER_API_KEY',
    send_session_header: 0,
    active: 1,
    created_at: '2026-12-02T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  },
] as const;

// The runner passes Kysely<unknown>; the typed cast keeps table names checked.
export async function seed(runnerDb: Kysely<unknown>): Promise<void> {
  const db = runnerDb as Kysely<Database>;
  await db
    .insertInto('providers')
    .values(PROVIDER_ROWS.map((row) => ({ ...row })))
    .onConflict((oc) => oc.column('id').doNothing())
    .execute();
}
