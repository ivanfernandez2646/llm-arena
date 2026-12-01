import type { Provider } from './Provider';

export interface ProviderRepository {
  findActive(): Promise<Provider[]>;
}
