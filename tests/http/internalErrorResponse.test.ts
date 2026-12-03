import { describe, expect, it } from 'vitest';
import { internalErrorResponse } from '../../src/pages/api/admin/providers/errorResponse';

interface InternalErrorBody {
  error: { code: string; message: string; detail?: string; requestId: string };
}

async function readBody(response: Response): Promise<InternalErrorBody> {
  return (await response.json()) as InternalErrorBody;
}

describe('internalErrorResponse', () => {
  it('returns a generic 500 without detail when details are not exposed', async () => {
    const response = internalErrorResponse(new Error('database path /secret/location is locked'), false);

    expect(response.status).toBe(500);
    const body = await readBody(response);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Unexpected server failure');
    expect(body.error.detail).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('secret/location');
    expect(body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('includes the error name and message as detail when details are exposed', async () => {
    const response = internalErrorResponse(new TypeError('cannot read properties of undefined'), true);

    expect(response.status).toBe(500);
    const body = await readBody(response);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Unexpected server failure');
    expect(body.error.detail).toBe('TypeError: cannot read properties of undefined');
  });

  it('describes non-Error throwables as strings when details are exposed', async () => {
    const response = internalErrorResponse('plain failure', true);

    const body = await readBody(response);
    expect(body.error.detail).toBe('plain failure');
  });
});
