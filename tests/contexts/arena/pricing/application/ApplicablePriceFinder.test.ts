import { describe, expect, it } from 'vitest';
import { ApplicablePriceFinder } from '../../../../../src/contexts/arena/pricing/application/find/ApplicablePriceFinder';
import { PriceVersionMother } from '../domain/PriceVersion.mother';
import { MotherCreator } from '../../../../support/MotherCreator';

class InMemoryPriceVersionRepository {
  private readonly versions: ReturnType<typeof PriceVersionMother.create>[] = [];

  async save(version: (typeof this.versions)[number]): Promise<void> {
    this.versions.push(version);
  }

  async findApplicable(modelId: string, at: string) {
    const candidates = this.versions
      .filter((version) => version.toPrimitives().modelId === modelId)
      .filter((version) => version.isApplicableAt(at))
      .sort((a, b) => {
        const pa = a.toPrimitives();
        const pb = b.toPrimitives();
        if (pa.effectiveFrom !== pb.effectiveFrom) {
          return pa.effectiveFrom < pb.effectiveFrom ? -1 : 1;
        }
        if (pa.createdAt !== pb.createdAt) {
          return pa.createdAt < pb.createdAt ? -1 : 1;
        }
        return pa.id < pb.id ? -1 : 1;
      });
    return candidates.at(-1) ?? null;
  }

  async searchByModel(modelId: string) {
    return this.versions.filter((version) => version.toPrimitives().modelId === modelId);
  }
}

describe('ApplicablePriceFinder', () => {
  it('selects the version exactly at the boundary instant', async () => {
    const modelId = MotherCreator.uuid();
    const repository = new InMemoryPriceVersionRepository();
    const finder = new ApplicablePriceFinder(repository);
    const effectiveFrom = '2026-12-01T10:00:00.000Z';
    const version = PriceVersionMother.create({ modelId, effectiveFrom });
    await repository.save(version);

    expect(await finder.execute({ modelId, at: '2026-12-01T09:59:59.999Z' })).toBeNull();
    expect(
      (await finder.execute({ modelId, at: effectiveFrom }))?.toPrimitives().id,
    ).toBe(version.toPrimitives().id);
  });

  it('returns null one millisecond before the first version', async () => {
    const modelId = MotherCreator.uuid();
    const repository = new InMemoryPriceVersionRepository();
    const finder = new ApplicablePriceFinder(repository);
    await repository.save(
      PriceVersionMother.create({ modelId, effectiveFrom: '2026-12-01T10:00:00.000Z' }),
    );

    expect(await finder.execute({ modelId, at: '2026-12-01T09:59:59.999Z' })).toBeNull();
  });

  it('ignores a future version at an earlier instant and selects it at its own instant', async () => {
    const modelId = MotherCreator.uuid();
    const repository = new InMemoryPriceVersionRepository();
    const finder = new ApplicablePriceFinder(repository);
    const past = PriceVersionMother.create({
      modelId,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
      inputUsdPerMillion: '1',
    });
    const future = PriceVersionMother.create({
      modelId,
      effectiveFrom: '2027-01-01T00:00:00.000Z',
      inputUsdPerMillion: '5',
    });
    await repository.save(past);
    await repository.save(future);

    expect(
      (await finder.execute({ modelId, at: '2026-06-01T00:00:00.000Z' }))?.toPrimitives()
        .inputUsdPerMillion,
    ).toBe('1');
    expect(
      (await finder.execute({ modelId, at: '2027-01-01T00:00:00.000Z' }))?.toPrimitives()
        .inputUsdPerMillion,
    ).toBe('5');
  });

  it('resolves duplicate effective_from by latest created_at, then highest id', async () => {
    const modelId = MotherCreator.uuid();
    const repository = new InMemoryPriceVersionRepository();
    const finder = new ApplicablePriceFinder(repository);
    const instant = '2026-12-01T10:00:00.000Z';
    const older = PriceVersionMother.create({
      modelId,
      effectiveFrom: instant,
      createdAt: '2026-12-01T08:00:00.000Z',
      outputUsdPerMillion: '1',
    });
    const newer = PriceVersionMother.create({
      modelId,
      effectiveFrom: instant,
      createdAt: '2026-12-01T09:00:00.000Z',
      outputUsdPerMillion: '9',
    });
    await repository.save(older);
    await repository.save(newer);

    expect(
      (await finder.execute({ modelId, at: instant }))?.toPrimitives().outputUsdPerMillion,
    ).toBe('9');
  });

  it('resolves identical effective_from and created_at by highest id lexicographically', async () => {
    const modelId = MotherCreator.uuid();
    const repository = new InMemoryPriceVersionRepository();
    const finder = new ApplicablePriceFinder(repository);
    const instant = '2026-12-01T10:00:00.000Z';
    const createdAt = '2026-12-01T09:00:00.000Z';
    const low = PriceVersionMother.create({
      id: '00000000-0000-4000-8000-000000000001',
      modelId,
      effectiveFrom: instant,
      createdAt,
      outputUsdPerMillion: '1',
    });
    const high = PriceVersionMother.create({
      id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
      modelId,
      effectiveFrom: instant,
      createdAt,
      outputUsdPerMillion: '8',
    });
    await repository.save(low);
    await repository.save(high);

    expect(
      (await finder.execute({ modelId, at: instant }))?.toPrimitives().outputUsdPerMillion,
    ).toBe('8');
  });
});
