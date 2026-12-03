export class DuplicateModelResult extends Error {
  constructor(modelId: string) {
    super(`Model ${modelId} already has a result in this benchmark`);
    this.name = 'DuplicateModelResult';
  }
}
