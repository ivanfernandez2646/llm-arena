import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTER_STATE,
  analyticsQuery,
  applyDayChange,
  applyModelChange,
  applyProviderChange,
  clearDateRange,
  dayStartUtc,
  isDayRangeValid,
  modelOptions,
  nextDay,
  providerOptions,
  type AnalyticsFilterState,
} from '../../../../src/ui/screens/analytics/analyticsFilterState';

function filterState(overrides: Partial<AnalyticsFilterState> = {}): AnalyticsFilterState {
  return { ...EMPTY_FILTER_STATE, ...overrides };
}

describe('analytics filter state', () => {
  describe('isDayRangeValid', () => {
    it('accepts open ranges and ordered boundaries', () => {
      expect(isDayRangeValid(filterState())).toBe(true);
      expect(isDayRangeValid(filterState({ fromDay: '2026-12-01' }))).toBe(true);
      expect(isDayRangeValid(filterState({ toDay: '2026-12-01' }))).toBe(true);
      expect(isDayRangeValid(filterState({ fromDay: '2026-12-01', toDay: '2026-12-01' }))).toBe(true);
      expect(isDayRangeValid(filterState({ fromDay: '2026-12-01', toDay: '2026-12-02' }))).toBe(true);
    });

    it('rejects a range whose start is after its end', () => {
      expect(isDayRangeValid(filterState({ fromDay: '2026-12-03', toDay: '2026-12-02' }))).toBe(false);
    });
  });

  describe('dayStartUtc and nextDay', () => {
    it('maps a date-only input to the explicit UTC day boundary', () => {
      expect(dayStartUtc('2026-12-01')).toBe('2026-12-01T00:00:00.000Z');
      expect(dayStartUtc('not-a-day')).toBeNull();
    });

    it('rolls to the next UTC day crossing month and year edges', () => {
      expect(nextDay('2026-12-31')).toBe('2027-01-01');
      expect(nextDay('2026-02-28')).toBe('2026-03-01');
      expect(nextDay('2026-12-09')).toBe('2026-12-10');
    });
  });

  describe('analyticsQuery', () => {
    it('produces null boundaries for an empty filter', () => {
      expect(analyticsQuery(EMPTY_FILTER_STATE)).toEqual({
        from: null,
        to: null,
        providerId: null,
        modelId: null,
      });
    });

    it('converts from to the inclusive start of the day and to to the exclusive start of the next day', () => {
      expect(
        analyticsQuery(filterState({ fromDay: '2026-12-01', toDay: '2026-12-02', providerId: 'p1', modelId: 'm1' })),
      ).toEqual({
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-03T00:00:00.000Z',
        providerId: 'p1',
        modelId: 'm1',
      });
    });

    it('returns null for an inverted range so no request is made', () => {
      expect(analyticsQuery(filterState({ fromDay: '2026-12-03', toDay: '2026-12-02' }))).toBeNull();
    });
  });

  describe('provider and model option derivation', () => {
    const models = [
      { modelId: 'm-b', modelDisplayName: 'Beta Model', providerId: 'p1', providerName: 'Provider One' },
      { modelId: 'm-a', modelDisplayName: 'Alpha Model', providerId: 'p2', providerName: 'Provider Two' },
      { modelId: 'm-c', modelDisplayName: 'Gamma Model', providerId: 'p1', providerName: 'Provider One' },
    ];

    it('derives distinct provider options from historical labels', () => {
      expect(providerOptions(models)).toEqual([
        { id: 'p1', label: 'Provider One' },
        { id: 'p2', label: 'Provider Two' },
      ]);
    });

    it('limits model options to the selected provider', () => {
      expect(modelOptions(models, 'p1', '')).toEqual([
        { id: 'm-b', label: 'Beta Model' },
        { id: 'm-c', label: 'Gamma Model' },
      ]);
    });

    it('keeps every model as an option while no provider is selected', () => {
      expect(modelOptions(models, '', '').map(option => option.id)).toEqual(['m-a', 'm-b', 'm-c']);
    });

    it('keeps an applied model filter visible even when it does not belong to the new provider', () => {
      const options = modelOptions(models, 'p2', 'm-b');
      expect(options.map(option => option.id)).toEqual(['m-b', 'm-a']);
      expect(options[0]?.label).toBe('Beta Model — Provider One');
    });

    it('does not duplicate the applied model when it belongs to the scoped provider', () => {
      expect(modelOptions(models, 'p1', 'm-b')).toEqual([
        { id: 'm-b', label: 'Beta Model' },
        { id: 'm-c', label: 'Gamma Model' },
      ]);
    });

    it('drops the applied option only when it is unknown', () => {
      expect(modelOptions(models, 'p1', 'm-deleted')).toEqual([
        { id: 'm-b', label: 'Beta Model' },
        { id: 'm-c', label: 'Gamma Model' },
      ]);
    });
  });

  describe('state transitions', () => {
    it('changes the provider without discarding the applied model filter', () => {
      const next = applyProviderChange(filterState({ modelId: 'm-b', providerId: 'p1' }), 'p2');
      expect(next).toEqual({ fromDay: '', toDay: '', providerId: 'p2', modelId: 'm-b' });
    });

    it('applies a model change and a day change immutably', () => {
      expect(applyModelChange(filterState({ providerId: 'p1' }), 'm-c').modelId).toBe('m-c');
      const withDays = applyDayChange(filterState(), { fromDay: '2026-12-01', toDay: '2026-12-02' });
      expect(withDays).toEqual({ fromDay: '2026-12-01', toDay: '2026-12-02', providerId: '', modelId: '' });
    });

    it('clears only the date range and keeps provider and model filters', () => {
      const next = clearDateRange(filterState({ fromDay: '2026-12-01', toDay: '2026-12-02', providerId: 'p1', modelId: 'm-b' }));
      expect(next).toEqual({ fromDay: '', toDay: '', providerId: 'p1', modelId: 'm-b' });
    });
  });
});
