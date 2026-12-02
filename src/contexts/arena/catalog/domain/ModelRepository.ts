import type { Model, ModelPrimitives } from './Model';

export interface ModelRepository {
  search(providerId: string | null, includeInactive: boolean): Promise<Model[]>;
  find(id: string): Promise<Model | null>;
  save(model: Model): Promise<void>;
  existsByExternalId(
    providerId: string,
    externalModelId: string,
    exceptId?: string,
  ): Promise<boolean>;
}

export type { Model, ModelPrimitives };
