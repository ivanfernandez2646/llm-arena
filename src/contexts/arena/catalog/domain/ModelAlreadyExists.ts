export class ModelAlreadyExists extends Error {
  constructor(externalModelId: string) {
    super(`A model with external ID "${externalModelId}" already exists for this provider`);
    this.name = 'ModelAlreadyExists';
  }
}
