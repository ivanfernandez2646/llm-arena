import { describe, expect, it } from 'vitest';
import { BenchmarkLister } from '../../../../../src/contexts/arena/benchmarking/application/find/BenchmarkLister';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';
import { InvalidPagination } from '../../../../../src/contexts/arena/benchmarking/domain/InvalidPagination';
import type { BenchmarkSummaryPrimitives } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkSummary';
import { BenchmarkRepositoryMock } from '../../../../../src/contexts/arena/benchmarking/application/__mocks__/BenchmarkRepositoryMock';

function summary(overrides: Partial<BenchmarkSummaryPrimitives> = {}): BenchmarkSummaryPrimitives {
  return {
    id: crypto.randomUUID(),
    prompt: 'Compare these two answers',
    status: 'succeeded',
    startedAt: '2026-12-08T10:00:00.000Z',
    modelCount: 2,
    ...overrides,
  };
}

describe('BenchmarkLister', () => {
  it('applies the default page, page size and no status filter', async () => {
    const repository = new BenchmarkRepositoryMock();
    const lister = new BenchmarkLister(repository);

    const result = await lister.execute({ page: null, pageSize: null, status: null });

    expect(repository.listCalls).toEqual([{ page: 1, pageSize: 20, status: null }]);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(20);
    expect(result.totalItems).toBe(0);
    expect(result.totalPages).toBe(0);
    expect(result.items).toEqual([]);
  });

  it('passes validated criteria through and returns the pagination envelope', async () => {
    const repository = new BenchmarkRepositoryMock().willList({
      items: [summary(), summary()],
      totalItems: 21,
    });
    const lister = new BenchmarkLister(repository);

    const result = await lister.execute({ page: 3, pageSize: 10, status: 'partial_failure' });

    expect(repository.listCalls).toEqual([{ page: 3, pageSize: 10, status: 'partial_failure' }]);
    expect(result.items).toHaveLength(2);
    expect(result.page).toBe(3);
    expect(result.pageSize).toBe(10);
    expect(result.totalItems).toBe(21);
    expect(result.totalPages).toBe(3);
  });

  it('accepts the maximum page size of 100', async () => {
    const repository = new BenchmarkRepositoryMock();
    const lister = new BenchmarkLister(repository);

    const result = await lister.execute({ page: null, pageSize: 100, status: null });

    expect(result.pageSize).toBe(100);
    expect(repository.listCalls[0]?.pageSize).toBe(100);
  });

  it.each([0, -1, 2.5])('rejects page %s with a field error on page', async page => {
    const lister = new BenchmarkLister(new BenchmarkRepositoryMock());

    const failure = lister.execute({ page, pageSize: null, status: null });

    await expect(failure).rejects.toThrow(InvalidPagination);
    await expect(failure).rejects.toMatchObject({ field: 'page' });
  });

  it.each([0, -5, 101, 7.5])('rejects pageSize %s with a field error on pageSize', async pageSize => {
    const lister = new BenchmarkLister(new BenchmarkRepositoryMock());

    const failure = lister.execute({ page: null, pageSize, status: null });

    await expect(failure).rejects.toThrow(InvalidPagination);
    await expect(failure).rejects.toMatchObject({ field: 'pageSize' });
  });

  it('rejects an unknown status value as an invalid argument', async () => {
    const lister = new BenchmarkLister(new BenchmarkRepositoryMock());

    const failure = lister.execute({ page: null, pageSize: null, status: 'exploded' });

    await expect(failure).rejects.toThrow(InvalidArgumentError);
    await expect(failure).rejects.toThrow('not a valid benchmark status');
  });

  it('rounds total pages up for a partial last page', async () => {
    const repository = new BenchmarkRepositoryMock().willList({
      items: [summary()],
      totalItems: 41,
    });
    const lister = new BenchmarkLister(repository);

    const result = await lister.execute({ page: null, pageSize: null, status: null });

    expect(result.totalPages).toBe(3);
  });
});
