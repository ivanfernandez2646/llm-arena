import type { BenchmarkRepository } from '../../domain/BenchmarkRepository';
import type { BenchmarkStatusValue } from '../../domain/BenchmarkStatus';
import { BenchmarkStatus } from '../../domain/BenchmarkStatus';
import { InvalidPagination } from '../../domain/InvalidPagination';
import type { BenchmarkSummaryPrimitives } from '../../domain/BenchmarkSummary';

export interface BenchmarkListRequest {
  page: number | null;
  pageSize: number | null;
  status: string | null;
}

export interface BenchmarkListerResult {
  items: BenchmarkSummaryPrimitives[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export class BenchmarkLister {
  constructor(private readonly repository: BenchmarkRepository) {}

  async execute(request: BenchmarkListRequest): Promise<BenchmarkListerResult> {
    const page = validatedPage(request.page);
    const pageSize = validatedPageSize(request.pageSize);
    const status = validatedStatus(request.status);
    const listPage = await this.repository.list({ page, pageSize, status });
    return {
      items: listPage.items,
      page,
      pageSize,
      totalItems: listPage.totalItems,
      totalPages: Math.ceil(listPage.totalItems / pageSize),
    };
  }
}

function validatedPage(raw: number | null): number {
  if (raw === null) {
    return DEFAULT_PAGE;
  }
  if (!Number.isInteger(raw) || raw < 1) {
    throw new InvalidPagination('page', 'page must be an integer greater than or equal to 1');
  }
  return raw;
}

function validatedPageSize(raw: number | null): number {
  if (raw === null) {
    return DEFAULT_PAGE_SIZE;
  }
  if (!Number.isInteger(raw) || raw < 1 || raw > MAX_PAGE_SIZE) {
    throw new InvalidPagination('pageSize', `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }
  return raw;
}

function validatedStatus(raw: string | null): BenchmarkStatusValue | null {
  if (raw === null) {
    return null;
  }
  return BenchmarkStatus.fromValue(raw).value;
}
