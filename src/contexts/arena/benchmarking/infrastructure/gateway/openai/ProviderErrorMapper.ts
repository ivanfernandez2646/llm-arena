import type { ErrorCategoryValue } from '../../../domain/ErrorCategory';

export interface MappedProviderError {
  category: ErrorCategoryValue;
  message: string | null;
  httpStatus: number | null;
  requestId: string | null;
}

const MAX_MESSAGE_CHARS = 300;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeMessage(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (cleaned.length === 0) {
    return null;
  }
  return cleaned.length > MAX_MESSAGE_CHARS ? `${cleaned.slice(0, MAX_MESSAGE_CHARS)}…` : cleaned;
}

function requestIdFrom(bodyText: string | null, headers: Headers | null): string | null {
  const headerValue = headers?.get('x-request-id') ?? headers?.get('request-id');
  if (headerValue !== null && headerValue !== undefined && headerValue.trim().length > 0) {
    return sanitizeMessage(headerValue);
  }
  if (bodyText !== null) {
    try {
      const payload: unknown = JSON.parse(bodyText);
      const candidates = [
        isRecord(payload) ? payload['request_id'] : undefined,
        isRecord(payload) ? payload['requestId'] : undefined,
        isRecord(payload) && isRecord(payload['error']) ? payload['error']['request_id'] : undefined,
      ];
      for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim().length > 0) {
          return sanitizeMessage(candidate);
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}

function safeBodyMessage(bodyText: string | null): string | null {
  if (bodyText === null) {
    return null;
  }
  try {
    const payload: unknown = JSON.parse(bodyText);
    if (!isRecord(payload)) {
      return null;
    }
    if (isRecord(payload['error'])) {
      return sanitizeMessage(payload['error']['message']);
    }
    return sanitizeMessage(payload['message']);
  } catch {
    return null;
  }
}

export class ProviderErrorMapper {
  static configuration(reason: string): MappedProviderError {
    return { category: 'configuration', message: reason, httpStatus: null, requestId: null };
  }

  static fromHttp(status: number, bodyText: string | null, headers: Headers | null): MappedProviderError {
    let category: ErrorCategoryValue;
    let fallbackMessage: string;
    switch (status) {
      case 401:
        category = 'authentication';
        fallbackMessage = 'The provider rejected the credential (HTTP 401)';
        break;
      case 403:
        category = 'authentication';
        fallbackMessage = 'The provider denied access or entitlement (HTTP 403)';
        break;
      case 429:
        category = 'rate_limit';
        fallbackMessage = 'The provider rate limited the request (HTTP 429)';
        break;
      case 408:
      case 504:
        category = 'timeout';
        fallbackMessage = `The provider timed out (HTTP ${status})`;
        break;
      default:
        category = 'provider';
        fallbackMessage = `The provider returned HTTP ${status}`;
        break;
    }
    return {
      category,
      message: safeBodyMessage(bodyText) ?? fallbackMessage,
      httpStatus: status,
      requestId: requestIdFrom(bodyText, headers),
    };
  }

  static fromTransport(error: unknown): MappedProviderError {
    if (isAbortLike(error)) {
      return {
        category: 'timeout',
        message: 'The request was aborted after the configured timeout',
        httpStatus: null,
        requestId: null,
      };
    }
    if (error instanceof TypeError) {
      return {
        category: 'network',
        message: 'The provider endpoint could not be reached',
        httpStatus: null,
        requestId: null,
      };
    }
    return {
      category: 'unknown',
      message: 'The provider request failed for an unclassified reason',
      httpStatus: null,
      requestId: null,
    };
  }

  static invalidResponse(reason: string): MappedProviderError {
    return { category: 'invalid_response', message: reason, httpStatus: null, requestId: null };
  }
}

function isAbortLike(error: unknown): boolean {
  if (isRecord(error) && isRecord(error['cause'])) {
    if (isAbortLike(error['cause'])) {
      return true;
    }
  }
  if (!(error instanceof Error)) {
    return false;
  }
  return error.name === 'AbortError' || error.name === 'TimeoutError';
}
