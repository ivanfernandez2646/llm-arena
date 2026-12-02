import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { ExternalModelId } from './ExternalModelId';
import { ModelDisplayName } from './ModelDisplayName';
import { ModelId } from './ModelId';

export interface ModelPrimitives {
  id: string;
  providerId: string;
  displayName: string;
  externalModelId: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateModelRequest {
  id: ModelId;
  providerId: string;
  displayName: ModelDisplayName;
  externalModelId: ExternalModelId;
  createdAt: string;
}

export interface UpdateModelChanges {
  displayName: ModelDisplayName;
  externalModelId: ExternalModelId;
  active: boolean;
}

export class Model extends AggregateRoot<ModelId> {
  private constructor(
    id: ModelId,
    readonly providerId: string,
    private readonly displayNameVo: ModelDisplayName,
    private readonly externalModelIdVo: ExternalModelId,
    readonly active: boolean,
    readonly createdAt: string,
    readonly updatedAt: string,
  ) {
    super(id);
  }

  static create(request: CreateModelRequest): Model {
    return new Model(
      request.id,
      request.providerId,
      request.displayName,
      request.externalModelId,
      true,
      request.createdAt,
      request.createdAt,
    );
  }

  static fromPrimitives(primitives: ModelPrimitives): Model {
    return new Model(
      ModelId.fromValue(primitives.id),
      primitives.providerId,
      ModelDisplayName.fromValue(primitives.displayName),
      ExternalModelId.fromValue(primitives.externalModelId),
      primitives.active,
      primitives.createdAt,
      primitives.updatedAt,
    );
  }

  get displayName(): string {
    return this.displayNameVo.value;
  }

  get externalModelId(): string {
    return this.externalModelIdVo.value;
  }

  update(changes: Partial<UpdateModelChanges>, updatedAt: string): Model {
    return new Model(
      this.id,
      this.providerId,
      changes.displayName ?? this.displayNameVo,
      changes.externalModelId ?? this.externalModelIdVo,
      changes.active ?? this.active,
      this.createdAt,
      updatedAt,
    );
  }

  deactivate(updatedAt: string): Model {
    return this.update({ active: false }, updatedAt);
  }

  toPrimitives(): ModelPrimitives {
    return {
      id: this.id.value,
      providerId: this.providerId,
      displayName: this.displayName,
      externalModelId: this.externalModelId,
      active: this.active,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}
