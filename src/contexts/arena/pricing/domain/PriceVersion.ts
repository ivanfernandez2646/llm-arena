import { AggregateRoot } from '../../shared/domain/AggregateRoot';
import { PriceEffectiveFrom } from './PriceEffectiveFrom';
import { PriceRate } from './PriceRate';
import { PriceVersionId } from './PriceVersionId';

export interface PriceVersionPrimitives {
  id: string;
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl: string | null;
  note: string | null;
  createdAt: string;
}

export interface CreatePriceVersionRequest {
  id: PriceVersionId;
  modelId: string;
  inputUsdPerMillion: PriceRate;
  outputUsdPerMillion: PriceRate;
  effectiveFrom: PriceEffectiveFrom;
  sourceUrl: string | null;
  note: string | null;
  createdAt: string;
}

export class PriceVersion extends AggregateRoot<PriceVersionId> {
  private constructor(
    id: PriceVersionId,
    readonly modelId: string,
    private readonly inputRate: PriceRate,
    private readonly outputRate: PriceRate,
    private readonly effectiveFromVo: PriceEffectiveFrom,
    readonly sourceUrl: string | null,
    readonly note: string | null,
    readonly createdAt: string,
  ) {
    super(id);
  }

  static create(request: CreatePriceVersionRequest): PriceVersion {
    return new PriceVersion(
      request.id,
      request.modelId,
      request.inputUsdPerMillion,
      request.outputUsdPerMillion,
      request.effectiveFrom,
      request.sourceUrl,
      request.note,
      request.createdAt,
    );
  }

  static fromPrimitives(primitives: PriceVersionPrimitives): PriceVersion {
    return new PriceVersion(
      PriceVersionId.fromValue(primitives.id),
      primitives.modelId,
      PriceRate.fromValue(primitives.inputUsdPerMillion),
      PriceRate.fromValue(primitives.outputUsdPerMillion),
      PriceEffectiveFrom.fromValue(primitives.effectiveFrom),
      primitives.sourceUrl,
      primitives.note,
      primitives.createdAt,
    );
  }

  get inputUsdPerMillion(): string {
    return this.inputRate.value;
  }

  get outputUsdPerMillion(): string {
    return this.outputRate.value;
  }

  get effectiveFrom(): string {
    return this.effectiveFromVo.value;
  }
  isApplicableAt(at: string): boolean {
    return this.effectiveFromVo.value <= at;
  }

  toPrimitives(): PriceVersionPrimitives {
    return {
      id: this.id.value,
      modelId: this.modelId,
      inputUsdPerMillion: this.inputRate.value,
      outputUsdPerMillion: this.outputRate.value,
      effectiveFrom: this.effectiveFromVo.value,
      sourceUrl: this.sourceUrl,
      note: this.note,
      createdAt: this.createdAt,
    };
  }
}
