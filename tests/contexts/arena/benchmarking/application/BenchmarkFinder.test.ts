import { describe, expect, it } from 'vitest';
import { BenchmarkFinder } from '../../../../../src/contexts/arena/benchmarking/application/find/BenchmarkFinder';
import { BenchmarkRepositoryMock } from '../../../../../src/contexts/arena/benchmarking/application/__mocks__/BenchmarkRepositoryMock';
import { BenchmarkNotFound } from '../../../../../src/contexts/arena/benchmarking/domain/BenchmarkNotFound';
import { InvalidArgumentError } from '../../../../../src/contexts/arena/shared/domain/InvalidArgumentError';
import { BenchmarkMother } from '../domain/Benchmark.mother';

describe('BenchmarkFinder', () => {
  it('returns the full persisted snapshot without calling any provider', async () => {
    const repository = new BenchmarkRepositoryMock();
    const benchmark = BenchmarkMother.create();
    repository.willFind(benchmark.id.value, benchmark);
    const finder = new BenchmarkFinder(repository);

    const primitives = await finder.execute(benchmark.id.value);
    expect(primitives.id).toBe(benchmark.id.value);
    expect(primitives.prompt).toBe(benchmark.prompt);
    expect(primitives.commonSettings.version).toBe(1);
    expect(primitives.results).toHaveLength(1);
    expect(primitives.results[0]?.externalModelIdSnapshot).toBeTruthy();
  });

  it('throws BenchmarkNotFound for an unknown ID', async () => {
    const repository = new BenchmarkRepositoryMock();
    const finder = new BenchmarkFinder(repository);
    await expect(finder.execute('11111111-1111-4111-8111-111111111111')).rejects.toBeInstanceOf(BenchmarkNotFound);
  });

  it('rejects a malformed benchmark ID', async () => {
    const finder = new BenchmarkFinder(new BenchmarkRepositoryMock());
    await expect(finder.execute('not-a-uuid')).rejects.toBeInstanceOf(InvalidArgumentError);
  });
});
