export class InvalidResultPersistence extends Error {
  constructor(operation: string, reason: string) {
    super(`Invalid result persistence in ${operation}: ${reason}`);
    this.name = 'InvalidResultPersistence';
  }
}
