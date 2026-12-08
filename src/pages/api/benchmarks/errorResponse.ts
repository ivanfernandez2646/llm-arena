import { InactiveModel } from '../../../contexts/arena/catalog/domain/InactiveModel';
import { InactiveProvider } from '../../../contexts/arena/catalog/domain/InactiveProvider';
import { ModelNotFound } from '../../../contexts/arena/catalog/domain/ModelNotFound';
import { BenchmarkNotFound } from '../../../contexts/arena/benchmarking/domain/BenchmarkNotFound';
import { InvalidModelSelection } from '../../../contexts/arena/benchmarking/domain/InvalidModelSelection';
import { InvalidPagination } from '../../../contexts/arena/benchmarking/domain/InvalidPagination';
import { DuplicateModelResult } from '../../../contexts/arena/benchmarking/domain/DuplicateModelResult';
import { InvalidPrompt } from '../../../contexts/arena/benchmarking/domain/InvalidPrompt';
import { InvalidArgumentError } from '../../../contexts/arena/shared/domain/InvalidArgumentError';
import { errorResponse, internalErrorResponse } from '../admin/providers/errorResponse';

// docs/api.md §5: unknown or inactive models are request validation failures (422),
// never a 404, because the start request itself is not the missing resource.
export function benchmarkDomainErrorResponse(error: unknown): Response {
  if (error instanceof InvalidPrompt) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { prompt: error.message });
  }
  if (error instanceof InvalidModelSelection || error instanceof DuplicateModelResult) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { modelIds: error.message });
  }
  if (error instanceof ModelNotFound) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { modelIds: error.message });
  }
  if (error instanceof InactiveModel || error instanceof InactiveProvider) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { modelIds: error.message });
  }
  if (error instanceof InvalidPagination) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message, { [error.field]: error.message });
  }
  if (error instanceof InvalidArgumentError) {
    return errorResponse(422, 'VALIDATION_ERROR', error.message);
  }
  if (error instanceof BenchmarkNotFound) {
    return errorResponse(404, 'NOT_FOUND', error.message);
  }
  return internalErrorResponse(error);
}

export { errorResponse, internalErrorResponse, jsonParseError, zodFieldErrors, type FieldErrors } from '../admin/providers/errorResponse';
