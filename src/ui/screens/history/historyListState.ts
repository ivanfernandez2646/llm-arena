export interface HistoryListState {
  page: number;
  status: string | null;
}

export function clampPage(requested: number, totalPages: number): number {
  const lastPage = Math.max(1, totalPages);
  if (!Number.isInteger(requested) || requested < 1) {
    return 1;
  }
  return Math.min(requested, lastPage);
}

export function applyPageChange(state: HistoryListState, requested: number, totalPages: number): HistoryListState {
  return { ...state, page: clampPage(requested, totalPages) };
}

export function applyStatusChange(state: HistoryListState, status: string | null): HistoryListState {
  return { page: 1, status };
}
