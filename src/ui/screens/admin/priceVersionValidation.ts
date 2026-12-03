import type { FieldIssue } from '../../components/FormFields';
import type { PriceVersion } from '../../domain/types';

export const PRICE_FIELD_IDS = {
  model: 'price-model',
  input: 'price-input',
  output: 'price-output',
  effectiveFrom: 'price-effective-from',
} as const;

export interface PriceVersionDraft {
  modelId: string;
  inputPrice: string;
  outputPrice: string;
  effectiveFrom: string;
}

const ISO_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function validatePriceVersion(draft: PriceVersionDraft, prices: PriceVersion[]): FieldIssue[] {
  const issues: FieldIssue[] = [];

  if (!draft.modelId) {
    issues.push({ fieldId: PRICE_FIELD_IDS.model, message: 'Select a model.' });
  }

  const inputError = priceError(draft.inputPrice);
  if (inputError) issues.push({ fieldId: PRICE_FIELD_IDS.input, message: inputError });

  const outputError = priceError(draft.outputPrice);
  if (outputError) issues.push({ fieldId: PRICE_FIELD_IDS.output, message: outputError });

  if (!ISO_DAY_PATTERN.test(draft.effectiveFrom) || Number.isNaN(Date.parse(draft.effectiveFrom))) {
    issues.push({ fieldId: PRICE_FIELD_IDS.effectiveFrom, message: 'Enter a valid effective date.' });
  } else if (prices.some(price => price.modelId === draft.modelId && price.effectiveFrom === draft.effectiveFrom)) {
    issues.push({
      fieldId: PRICE_FIELD_IDS.effectiveFrom,
      message: 'This model already has a price version starting on this date.',
    });
  }

  return issues;
}

function priceError(value: string): string | null {
  if (value.trim() === '') return 'Enter a price.';
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? null : 'Enter a price of 0 or more.';
}
