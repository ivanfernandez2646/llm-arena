import { ModelNotFound } from '../../domain/ModelNotFound';
import type { Model } from '../../domain/Model';
import type { ModelRepository } from '../../domain/ModelRepository';

export class ModelFinder {
  constructor(private readonly repository: ModelRepository) {}

  async execute(id: string): Promise<Model> {
    const model = await this.repository.find(id);
    if (model === null) {
      throw new ModelNotFound(id);
    }
    return model;
  }
}
