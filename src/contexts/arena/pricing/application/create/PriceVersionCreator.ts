import type { ModelFinder } from '../../../catalog/application/find/ModelFinder';
import type { Clock } from '../../../shared/domain/Clock';
import type { UuidGenerator } from '../../../shared/domain/UuidGenerator';
import { PriceEffectiveFrom } from '../../domain/PriceEffectiveFrom';
import { PriceRate } from '../../domain/PriceRate';
import { PriceVersion } from '../../domain/PriceVersion';
import { PriceVersionId } from '../../domain/PriceVersionId';
import type { PriceVersionRepository } from '../../domain/PriceVersionRepository';

export interface CreatePriceVersionCommand {
  modelId: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
  effectiveFrom: string;
  sourceUrl?: string | null;
  note?: string | null;
}

export class PriceVersionCreator {
  constructor(
    private readonly modelFinder: ModelFinder,
    private readonly repository: PriceVersionRepository,
    private readonly uuidGenerator: UuidGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(command: CreatePriceVersionCommand): Promise<PriceVersion> {
    await this.modelFinder.execute(command.modelId);

    const version = PriceVersion.create({
      id: PriceVersionId.fromValue(this.uuidGenerator.generate()),
      modelId: command.modelId,
      inputUsdPerMillion: PriceRate.fromValue(command.inputUsdPerMillion),
      outputUsdPerMillion: PriceRate.fromValue(command.outputUsdPerMillion),
      effectiveFrom: PriceEffectiveFrom.fromValue(command.effectiveFrom),
      sourceUrl: command.sourceUrl?.trim() ? command.sourceUrl : null,
      note: command.note?.trim() ? command.note : null,
      createdAt: this.clock.nowIso(),
    });

    await this.repository.save(version);
    return version;
  }
}
