export class ProviderNameAlreadyExists extends Error {
  constructor(name: string) {
    super(`A provider named "${name}" already exists`);
    this.name = 'ProviderNameAlreadyExists';
  }
}
