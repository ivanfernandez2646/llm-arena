import { InvalidArgumentError } from '../../../../contexts/arena/shared/domain/InvalidArgumentError';
import { InvalidPriceEffectiveFrom } from '../../../../contexts/arena/pricing/domain/InvalidPriceEffectiveFrom';
import { InvalidPriceRate } from '../../../../contexts/arena/pricing/domain/InvalidPriceRate';
import { ModelNotFound } from '../../../../contexts/arena/catalog/domain/ModelNotFound';
import { errorResponse } from '../providers/errorResponse';

export function priceDomainErrorResponse(error: unknown): Response {
  if (error instanceof InvalidPriceRate) {
    return errorResponse(400, 'VALIDATION_ERROR', error.message, {
      rate: error.message,
    });
  }
  if (error instanceof InvalidPriceEffectiveFrom) {
    return errorResponse(400, 'VALIDATION_ERROR', error.message, {
      effectiveFrom: error.message,
    });
  }
  if (error instanceof ModelNotFound) {
    return errorResponse(404, 'NOT_FOUND', error.message, { modelId: error.message });
  }
  if (error instanceof InvalidArgumentError) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message);
  }
  return errorResponse(500, 'INTERNAL_ERROR', 'Unexpected server failure');
}

export type { FieldErrors } from '../providers/errorResponse';
export {
  errorResponse,
  jsonParseError,
  zodFieldErrors,
} from '../providers/errorResponse';
