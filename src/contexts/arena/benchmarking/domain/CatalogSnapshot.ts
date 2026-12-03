import { InvalidArgumentError } from '../../shared/domain/InvalidArgumentError';

export interface CatalogSnapshotPrimitives {
  providerName: string;
  providerProtocol: string;
  modelDisplayName: string;
  externalModelId: string;
}

export class CatalogSnapshot {
  private constructor(readonly primitives: CatalogSnapshotPrimitives) {}

  static fromPrimitives(primitives: CatalogSnapshotPrimitives): CatalogSnapshot {
    const { providerName, providerProtocol, modelDisplayName, externalModelId } = primitives;
    for (const [field, value] of Object.entries({
      providerName,
      providerProtocol,
      modelDisplayName,
      externalModelId,
    })) {
      if (typeof value !== 'string' || value.trim().length === 0) {
        throw new InvalidArgumentError(`Catalog snapshot requires a non-empty ${field}`);
      }
    }
    return new CatalogSnapshot({
      providerName,
      providerProtocol,
      modelDisplayName,
      externalModelId,
    });
  }
}
