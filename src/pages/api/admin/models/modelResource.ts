import type { Model } from '../../../../contexts/arena/catalog/domain/Model';

export interface ModelResource {
  id: string;
  providerId: string;
  displayName: string;
  externalModelId: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toModelResource(model: Model): ModelResource {
  const primitives = model.toPrimitives();
  return {
    id: primitives.id,
    providerId: primitives.providerId,
    displayName: primitives.displayName,
    externalModelId: primitives.externalModelId,
    active: primitives.active,
    createdAt: primitives.createdAt,
    updatedAt: primitives.updatedAt,
  };
}
