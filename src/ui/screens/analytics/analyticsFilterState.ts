export interface AnalyticsFilterState {
  fromDay: string;
  toDay: string;
  providerId: string;
  modelId: string;
}

export const EMPTY_FILTER_STATE: AnalyticsFilterState = { fromDay: '', toDay: '', providerId: '', modelId: '' };

export interface AnalyticsQueryParams {
  from: string | null;
  to: string | null;
  providerId: string | null;
  modelId: string | null;
}

export interface FilterOption {
  id: string;
  label: string;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isDayRangeValid(state: AnalyticsFilterState): boolean {
  return state.fromDay === '' || state.toDay === '' || state.fromDay <= state.toDay;
}

export function dayStartUtc(day: string): string | null {
  return DAY_PATTERN.test(day) ? `${day}T00:00:00.000Z` : null;
}

export function nextDay(day: string): string {
  if (!DAY_PATTERN.test(day)) {
    return day;
  }
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function analyticsQuery(state: AnalyticsFilterState): AnalyticsQueryParams | null {
  if (!isDayRangeValid(state)) {
    return null;
  }
  return {
    from: dayStartUtc(state.fromDay),
    to: state.toDay === '' ? null : dayStartUtc(nextDay(state.toDay)),
    providerId: state.providerId === '' ? null : state.providerId,
    modelId: state.modelId === '' ? null : state.modelId,
  };
}

export function applyProviderChange(state: AnalyticsFilterState, providerId: string): AnalyticsFilterState {
  return { ...state, providerId };
}

export function applyModelChange(state: AnalyticsFilterState, modelId: string): AnalyticsFilterState {
  return { ...state, modelId };
}

export function applyDayChange(
  state: AnalyticsFilterState,
  patch: { fromDay?: string; toDay?: string },
): AnalyticsFilterState {
  return { ...state, ...patch };
}

export function clearDateRange(state: AnalyticsFilterState): AnalyticsFilterState {
  return { ...state, fromDay: '', toDay: '' };
}

export function providerOptions(
  models: ReadonlyArray<{ providerId: string | null; providerName: string }>,
): FilterOption[] {
  const byId = new Map<string, FilterOption>();
  for (const model of models) {
    if (model.providerId !== null && !byId.has(model.providerId)) {
      byId.set(model.providerId, { id: model.providerId, label: model.providerName });
    }
  }
  return [...byId.values()].sort((a, b) => compareLabels(a, b));
}

export function modelOptions(
  models: ReadonlyArray<{ modelId: string; modelDisplayName: string; providerId: string | null; providerName: string }>,
  providerId: string,
  appliedModelId: string,
): FilterOption[] {
  const scoped = models
    .filter(model => providerId === '' || model.providerId === providerId)
    .map(model => ({ id: model.modelId, label: model.modelDisplayName }))
    .sort((a, b) => compareLabels(a, b));
  if (appliedModelId === '' || scoped.some(option => option.id === appliedModelId)) {
    return scoped;
  }
  const applied = models.find(model => model.modelId === appliedModelId);
  if (applied === undefined) {
    return scoped;
  }
  return [
    { id: applied.modelId, label: `${applied.modelDisplayName} — ${applied.providerName}` },
    ...scoped,
  ];
}

function compareLabels(a: FilterOption, b: FilterOption): number {
  if (a.label < b.label) return -1;
  return a.label > b.label ? 1 : 0;
}
