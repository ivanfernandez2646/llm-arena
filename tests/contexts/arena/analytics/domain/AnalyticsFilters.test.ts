import { describe, expect, it } from 'vitest';
import { AnalyticsFilters } from '../../../../../src/contexts/arena/analytics/domain/AnalyticsFilters';
import { InvalidAnalyticsDateRange } from '../../../../../src/contexts/arena/analytics/domain/InvalidAnalyticsDateRange';

describe('AnalyticsFilters', () => {
  it('keeps every optional filter null when nothing is provided', () => {
    const filters = AnalyticsFilters.create({ from: null, to: null, providerId: null, modelId: null });
    expect(filters.toPrimitives()).toEqual({
      from: null,
      to: null,
      providerId: null,
      modelId: null,
    });
  });

  it('echoes the requested filters as normalized primitives', () => {
    const filters = AnalyticsFilters.create({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      providerId: 'provider-1',
      modelId: 'model-1',
    });
    expect(filters.toPrimitives()).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      providerId: 'provider-1',
      modelId: 'model-1',
    });
  });

  it('accepts a range with only one boundary', () => {
    const fromOnly = AnalyticsFilters.create({ from: '2026-12-01T00:00:00.000Z', to: null, providerId: null, modelId: null });
    const toOnly = AnalyticsFilters.create({ from: null, to: '2026-12-02T00:00:00.000Z', providerId: null, modelId: null });
    expect(fromOnly.from).toBe('2026-12-01T00:00:00.000Z');
    expect(toOnly.to).toBe('2026-12-02T00:00:00.000Z');
  });

  it('rejects an inverted range with InvalidAnalyticsDateRange', () => {
    expect(() =>
      AnalyticsFilters.create({
        from: '2026-12-02T00:00:00.000Z',
        to: '2026-12-01T00:00:00.000Z',
        providerId: null,
        modelId: null,
      }),
    ).toThrow(InvalidAnalyticsDateRange);
  });

  it('rejects an empty range where from equals to', () => {
    expect(() =>
      AnalyticsFilters.create({
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-01T00:00:00.000Z',
        providerId: null,
        modelId: null,
      }),
    ).toThrow(InvalidAnalyticsDateRange);
  });
});
