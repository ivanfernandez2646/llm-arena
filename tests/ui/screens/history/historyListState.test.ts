import { describe, expect, it } from 'vitest';
import {
  applyPageChange,
  applyStatusChange,
  clampPage,
} from '../../../../src/ui/screens/history/historyListState';

describe('history list state', () => {
  describe('clampPage', () => {
    it.each([
      [0, 5, 1],
      [-3, 5, 1],
      [2, 5, 2],
      [6, 5, 5],
      [3, 0, 1],
    ])('clamps page %s into 1..%s as %s', (requested, totalPages, expected) => {
      expect(clampPage(requested, totalPages)).toBe(expected);
    });
  });

  describe('applyPageChange', () => {
    it('clamps the requested page and keeps the applied status filter', () => {
      const next = applyPageChange({ page: 1, status: 'failed' }, 99, 3);

      expect(next).toEqual({ page: 3, status: 'failed' });
    });

    it('clamps out-of-range requests into the valid range', () => {
      const next = applyPageChange({ page: 4, status: null }, -2, 3);

      expect(next).toEqual({ page: 1, status: null });
    });
  });

  describe('applyStatusChange', () => {
    it('applies the filter and resets the pagination back to the first page', () => {
      const next = applyStatusChange({ page: 7, status: 'failed' }, 'succeeded');

      expect(next).toEqual({ page: 1, status: 'succeeded' });
    });

    it('clears the filter with the all-statuses option and still resets the page', () => {
      const next = applyStatusChange({ page: 2, status: 'failed' }, null);

      expect(next).toEqual({ page: 1, status: null });
    });
  });
});
