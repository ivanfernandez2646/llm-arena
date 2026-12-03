export class InactiveModel extends Error {
  constructor(modelId: string) {
    super(`Model ${modelId} is not active`);
    this.name = 'InactiveModel';
  }
}
