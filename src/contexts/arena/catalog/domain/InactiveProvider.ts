export class InactiveProvider extends Error {
  constructor(providerId: string) {
    super(`Provider ${providerId} is not active`);
    this.name = 'InactiveProvider';
  }
}
