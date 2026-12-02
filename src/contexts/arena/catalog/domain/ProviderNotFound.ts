export class ProviderNotFound extends Error {
  constructor(id: string) {
    super(`Provider ${id} was not found`);
    this.name = 'ProviderNotFound';
  }
}
