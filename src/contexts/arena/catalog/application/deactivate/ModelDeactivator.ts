import { ModelNotFound } from '../../domain/ModelNotFound';
import type { ModelRepository } from '../../domain/ModelRepository';
import type { Clock } from '../../../shared/domain/Clock';

export class ModelDeactivator {
  constructor(
    private readonly repository: ModelRepository,
    private readonly clock: Clock,
  ) {}

  async execute(id: string): Promise<void> {
    const model = await this.repository.find(id);
    if (model === null) {
      throw new ModelNotFound(id);
    }

    await this.repository.save(model.deactivate(this.clock.nowIso()));
  }
}
