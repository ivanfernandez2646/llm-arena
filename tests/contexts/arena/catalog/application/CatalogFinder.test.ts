import { describe, expect, it, vi } from 'vitest';
import { CatalogFinder } from '../../../../../src/contexts/arena/catalog/application/find/CatalogFinder';
import { ModelRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ModelRepositoryMock';
import { ProviderRepositoryMock } from '../../../../../src/contexts/arena/catalog/application/find/__mocks__/ProviderRepositoryMock';
import { ClockMock } from '../../../../../src/contexts/arena/shared/domain/__mocks__/ClockMock';
import { ProviderMother } from '../domain/Provider.mother';
import { ModelMother } from '../domain/Model.mother';
import { MotherCreator } from '../../../../support/MotherCreator';
import type { ApplicablePriceFinder } from '../../../../../src/contexts/arena/pricing/application/find/ApplicablePriceFinder';
import type { PriceVersion } from '../../../../../src/contexts/arena/pricing/domain/PriceVersion';

const REQUEST_INSTANT = '2026-12-01T10:00:00.000Z';

function applicablePriceFinderMock(
  hasApplicable: (modelId: string) => boolean,
): ApplicablePriceFinder {
  return {
    execute: vi.fn(async ({ modelId }: { modelId: string; at: string }) =>
      hasApplicable(modelId)
        ? ({ toPrimitives: () => ({ id: 'price-version' }) } as unknown as PriceVersion)
        : null,
    ),
  } as unknown as ApplicablePriceFinder;
}

function clock(): ClockMock {
  return new ClockMock(REQUEST_INSTANT);
}

describe('CatalogFinder', () => {
  it('returns active models of active providers with a real hasApplicablePrice at the request instant', async () => {
    const providerId = MotherCreator.uuid();
    const provider = ProviderMother.create({ id: providerId, name: 'OpenRouter', active: true });
    const priced = ModelMother.create({ providerId, displayName: 'GPT mini' });
    const unpriced = ModelMother.create({ providerId, displayName: 'Unpriced' });
    const pricedId = priced.toPrimitives().id;
    const unpricedId = unpriced.toPrimitives().id;
    const providerRepository = new ProviderRepositoryMock().willReturn([provider]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([priced, unpriced]);
    const applicablePriceFinder = applicablePriceFinderMock(
      (modelId) => modelId === pricedId,
    );
    const finder = new CatalogFinder(
      providerRepository,
      modelRepository,
      applicablePriceFinder,
      clock(),
    );

    const items = await finder.execute();

    expect(items).toEqual([
      {
        id: pricedId,
        displayName: 'GPT mini',
        externalModelId: priced.toPrimitives().externalModelId,
        providerId,
        providerName: 'OpenRouter',
        hasApplicablePrice: true,
      },
      {
        id: unpricedId,
        displayName: unpriced.toPrimitives().displayName,
        externalModelId: unpriced.toPrimitives().externalModelId,
        providerId,
        providerName: 'OpenRouter',
        hasApplicablePrice: false,
      },
    ]);
  });

  it('resolves the request instant once from the clock, not per model (spec 002 §4.3)', async () => {
    const providerId = MotherCreator.uuid();
    const provider = ProviderMother.create({ id: providerId, active: true });
    const models = [ModelMother.create({ providerId }), ModelMother.create({ providerId })];
    const providerRepository = new ProviderRepositoryMock().willReturn([provider]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn(models);
    const applicablePriceFinder = applicablePriceFinderMock(() => false);
    const finder = new CatalogFinder(
      providerRepository,
      modelRepository,
      applicablePriceFinder,
      clock(),
    );

    await finder.execute();

    const spy = applicablePriceFinder.execute as ReturnType<typeof vi.fn>;
    for (const call of spy.mock.calls) {
      expect(call[0]).toEqual({
        modelId: expect.any(String),
        at: REQUEST_INSTANT,
      });
    }
    expect(spy.mock.calls).toHaveLength(2);
  });

  it('excludes inactive models', async () => {
    const providerId = MotherCreator.uuid();
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ id: providerId, active: true }),
    ]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([]);
    const finder = new CatalogFinder(
      providerRepository,
      modelRepository,
      applicablePriceFinderMock(() => false),
      clock(),
    );

    expect(await finder.execute()).toEqual([]);
  });

  it('excludes models of inactive providers without querying their models', async () => {
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ active: false }),
    ]);
    const modelRepository = new ModelRepositoryMock();
    const applicablePriceFinder = applicablePriceFinderMock(() => false);
    const finder = new CatalogFinder(
      providerRepository,
      modelRepository,
      applicablePriceFinder,
      clock(),
    );

    expect(await finder.execute()).toEqual([]);
    expect(modelRepository.saved).toHaveLength(0);
    expect(applicablePriceFinder.execute as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  it('groups models under their provider name', async () => {
    const providerId = MotherCreator.uuid();
    const providerRepository = new ProviderRepositoryMock().willReturn([
      ProviderMother.create({ id: providerId, name: 'Google AI Studio', active: true }),
    ]);
    const modelRepository = new ModelRepositoryMock().willSearchReturn([
      ModelMother.create({ providerId }),
      ModelMother.create({ providerId }),
    ]);
    const finder = new CatalogFinder(
      providerRepository,
      modelRepository,
      applicablePriceFinderMock(() => false),
      clock(),
    );

    const items = await finder.execute();

    expect(items).toHaveLength(2);
    expect(items.every((item) => item.providerName === 'Google AI Studio')).toBe(true);
  });
});
