import { describe, expect, it } from 'vitest';
import {
  applicableVersion,
  modelsWithoutApplicablePrice,
} from '../../../src/components/admin/priceCoverage';

const MODEL_A = '11111111-1111-4111-8111-111111111111';
const MODEL_B = '22222222-2222-4222-8222-222222222222';

describe('applicableVersion', () => {
  it('selects the newest version not later than the instant', () => {
    const versions = [
      { modelId: MODEL_A, effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { modelId: MODEL_A, effectiveFrom: '2026-06-01T00:00:00.000Z' },
    ];

    expect(
      applicableVersion(versions, '2026-12-01T00:00:00.000Z')?.effectiveFrom,
    ).toBe('2026-06-01T00:00:00.000Z');
  });

  it('returns null before the first version and at the exact boundary selects it', () => {
    const versions = [{ modelId: MODEL_A, effectiveFrom: '2026-06-01T00:00:00.000Z' }];

    expect(applicableVersion(versions, '2026-05-31T23:59:59.999Z')).toBeNull();
    expect(
      applicableVersion(versions, '2026-06-01T00:00:00.000Z')?.effectiveFrom,
    ).toBe('2026-06-01T00:00:00.000Z');
  });

  it('never applies a future-dated version', () => {
    const versions = [{ modelId: MODEL_A, effectiveFrom: '2027-01-01T00:00:00.000Z' }];

    expect(applicableVersion(versions, '2026-12-01T00:00:00.000Z')).toBeNull();
  });
});

describe('modelsWithoutApplicablePrice', () => {
  it('lists only models without a version effective at the instant', () => {
    const versionsByModel = new Map([
      [MODEL_A, [{ modelId: MODEL_A, effectiveFrom: '2026-01-01T00:00:00.000Z' }]],
      [MODEL_B, [{ modelId: MODEL_B, effectiveFrom: '2027-01-01T00:00:00.000Z' }]],
    ]);

    expect(
      modelsWithoutApplicablePrice(
        [MODEL_A, MODEL_B],
        versionsByModel,
        '2026-12-01T00:00:00.000Z',
      ),
    ).toEqual([MODEL_B]);
  });

  it('includes models with no versions at all', () => {
    expect(
      modelsWithoutApplicablePrice(
        [MODEL_A, MODEL_B],
        new Map(),
        '2026-12-01T00:00:00.000Z',
      ),
    ).toEqual([MODEL_A, MODEL_B]);
  });
});
