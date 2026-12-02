export class ModelNotFound extends Error {
  constructor(id: string) {
    super(`Model ${id} was not found`);
    this.name = 'ModelNotFound';
  }
}
